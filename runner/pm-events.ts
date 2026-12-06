// Tells a project's PM session when a Dev's story is pushed, its PR opens or it is merged (#200039419,
// spike #200039417). The watch that writes <project>/.strike-trio/pm-events.log lives in
// commands/lib/stage-watch.mjs (#200039545): the PM session's listener runs it with no runner, and the runner
// runs the same watch with its own GitHub reader. The PM session listens through
// commands/lib/pm-events-listen.mjs with the Monitor tool. Each project has its own file, so an event only
// reaches that project's PM session. Here: the runner's side of it — whether the PM session is listening.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PM_EVENTS_FILE } from "../commands/lib/stage-watch.mjs";
import type { NotListening } from "../src/monitor/types.ts";
import type { Project } from "./config.ts";

export { createPmEventWatch, PM_EVENTS_FILE, PR_ASK_EVERY_MS } from "../commands/lib/stage-watch.mjs";

// The listener's cursor (commands/lib/pm-events-listen.mjs): how many bytes of the events file it has printed.
export const PM_EVENTS_CURSOR_FILE = join(".strike-trio", "pm-events.cursor");

// An event left unread this long means the PM session is not listening (#200039420): closed, or its Monitor
// expired and was not re-armed. The listener reads every second, so a minute is never a slow read.
export const NOT_LISTENING_AFTER_MS = 60_000;

function readCursor(repo: string): number {
  try {
    const value = Number(readFileSync(join(repo, PM_EVENTS_CURSOR_FILE), "utf8").trim());
    return Number.isInteger(value) && value > 0 ? value : 0;
  } catch {
    return 0; // Never listened: nothing read.
  }
}

// When the oldest event past the cursor was written, or null when everything was read. Only "something was
// missed" warns: a PM session closed overnight with nothing to hear is not behind.
function oldestUnread(repo: string): number | null {
  let events: Buffer;
  try {
    events = readFileSync(join(repo, PM_EVENTS_FILE));
  } catch {
    return null; // No events yet: nothing to hear.
  }
  const cursor = readCursor(repo);
  // Past the end means the file was cleared, and the listener then reads it from the start.
  const unread = events.subarray(cursor > events.length ? 0 : cursor).toString("utf8");
  const first = unread.split("\n").find((line) => line.trim());
  if (!first) return null;
  const at = Date.parse(first.split("\t")[0]);
  return Number.isNaN(at) ? null : at;
}

export function readNotListening(projects: Project[], now: number): NotListening[] {
  return projects.flatMap(({ product, repo }) => {
    const since = oldestUnread(repo);
    return since !== null && now - since >= NOT_LISTENING_AFTER_MS ? [{ product, since }] : [];
  });
}
