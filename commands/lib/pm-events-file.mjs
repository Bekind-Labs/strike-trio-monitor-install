// Writes the PM session's events file <project>/.strike-trio/pm-events.log (#200039545). Split out of
// stage-watch.mjs (#200039677); stage-watch.mjs re-exports it, so the runner and the listener import it from there.
// Node built-ins only, like the files beside it: Strike Trio copies them together.
import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

export const PM_EVENTS_FILE = join(".strike-trio", "pm-events.log");

export function writtenKeys(file) {
  try {
    return new Set(readFileSync(file, "utf8").split("\n").map((line) => line.split("\t")[1]));
  } catch {
    return new Set(); // No file yet: nothing was written.
  }
}

// The runner and the listener both write the file, so check-and-append runs under a lock: two writers that
// find the same event at the same moment would otherwise both find its key missing and both write it.
const LOCK_FILE = join(".strike-trio", "pm-events.lock");
const LOCK_WAIT_MS = 1000;
// A lock this old was left by a writer that died holding it: nothing holds the lock for more than a moment.
export const LOCK_STALE_MS = 10_000;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function takeLock(file) {
  const giveUpAt = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      closeSync(openSync(file, "wx"));
      return true;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
    }
    try {
      if (Date.now() - statSync(file).mtimeMs > LOCK_STALE_MS) rmSync(file, { force: true });
    } catch {
      // Released meanwhile: try again.
    }
    if (Date.now() > giveUpAt) return false; // Still held: the next tick writes these events.
    pause(5);
  }
}

// Runs fn while holding the lock file and returns what it returns, or null when the lock stayed held for
// LOCK_WAIT_MS: the caller tries again on its next tick.
export function withLock(lock, fn) {
  if (!takeLock(lock)) return null;
  try {
    return fn();
  } finally {
    rmSync(lock, { force: true });
  }
}

export function appendEvents(repo, events, at) {
  if (events.length === 0) return;
  const file = join(repo, PM_EVENTS_FILE);
  mkdirSync(dirname(file), { recursive: true });
  withLock(join(repo, LOCK_FILE), () => {
    const written = writtenKeys(file);
    const fresh = events.filter((event) => !written.has(event.key));
    if (fresh.length === 0) return;
    const time = new Date(at).toISOString();
    // One write per tick, whole lines only: the listener never sees half a line from us.
    appendFileSync(file, fresh.map((event) => `${time}\t${event.key}\t${event.text}\n`).join(""));
  });
}
