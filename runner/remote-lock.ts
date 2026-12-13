// The PIN lock on a remote panel's merge, Accept and Reject (#200040231, from spike #200040211 item 7). The gateway
// asks it before passing one of those presses on (gateway.ts); the panel only shows the refusal.
//   - One PIN per runner, four digits, set on the Mac's setup page. Only a salted scrypt hash is kept, in
//     <config dir>/remote-lock.json (0600) — apart from config.json; the PIN itself is never kept or logged.
//   - A panel is open while it was touched (input it reported, or a press) in the last 15 minutes; then it is locked
//     until the right PIN comes with a guarded press, or the PM presses UNLOCK on the setup page. A touch never wakes
//     a locked panel. A panel that reports no input at all (the R1 app today) is untouched.
//   - Five wrong PINs in a row block that panel until the PM resets it on the Mac. The count is per panel and kept on
//     disk, so a restart does not clear it. A PIN sent by an open panel is not looked at.
//   - With no PIN set, every guarded press from a remote panel is refused.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LockError } from "../src/monitor/wire.ts";

export const UNTOUCHED_MS = 15 * 60_000;
export const WRONG_PIN_LIMIT = 5;

export type LockState = "open" | "locked" | "blocked";
export type LockRefusal = LockError;
export type LockVerdict = { ok: true } | { ok: false; error: LockRefusal };

export type RemoteLock = {
  hasPin(): boolean;
  // false when it is not exactly four digits.
  setPin(pin: string): boolean;
  // The panel reported input or pressed something: keeps an open panel open, does nothing to a locked one.
  touched(id: string): void;
  state(id: string): LockState;
  // A guarded press from this panel, with the PIN it sent if any.
  judge(id: string, pin: string | undefined): LockVerdict;
  // UNLOCK and RESET on the setup page: open, with the wrong-PIN count cleared.
  unlock(id: string): void;
  // The panel's key was removed.
  forget(id: string): void;
};

const isPin = (pin: string) => /^[0-9]{4}$/.test(pin);

type Pin = { salt: string; hash: string };
type Panel = { wrong?: number; touchedAt?: string };
type Saved = { pin?: Pin; panels: Record<string, Panel> };

// A touch every couple of seconds is written at most once a minute: the saved time is then a little older, never newer.
const SAVE_TOUCH_MS = 60_000;

const hashOf = (pin: string, salt: string) => scryptSync(pin, Buffer.from(salt, "hex"), 32);

function load(file: string): Saved {
  try {
    const saved = JSON.parse(readFileSync(file, "utf8")) as Partial<Saved>;
    const pin = saved.pin && /^[0-9a-f]{32}$/.test(saved.pin.salt) && /^[0-9a-f]{64}$/.test(saved.pin.hash) ? { salt: saved.pin.salt, hash: saved.pin.hash } : undefined;
    const panels: Record<string, Panel> = {};
    for (const [id, panel] of Object.entries(saved.panels ?? {})) {
      panels[id] = {
        ...(Number.isInteger(panel?.wrong) && (panel.wrong as number) > 0 ? { wrong: panel.wrong } : {}),
        ...(typeof panel?.touchedAt === "string" && !Number.isNaN(Date.parse(panel.touchedAt)) ? { touchedAt: panel.touchedAt } : {}),
      };
    }
    return { ...(pin ? { pin } : {}), panels };
  } catch {
    return { panels: {} };
  }
}

export function openRemoteLock(dir: string, now: () => Date = () => new Date()): RemoteLock {
  const file = join(dir, "remote-lock.json");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const saved = load(file);
  // The newest touch of each panel; saved.panels holds what is on disk.
  const touchedAt = new Map<string, number>(Object.entries(saved.panels).flatMap(([id, p]) => (p.touchedAt ? [[id, Date.parse(p.touchedAt)]] : [])));

  const save = () => {
    writeFileSync(file, JSON.stringify(saved, null, 2), { mode: 0o600 });
    chmodSync(file, 0o600); // writeFileSync's mode applies only when it creates the file
  };
  const panel = (id: string): Panel => (saved.panels[id] ??= {});

  function state(id: string): LockState {
    if ((saved.panels[id]?.wrong ?? 0) >= WRONG_PIN_LIMIT) return "blocked";
    const at = touchedAt.get(id);
    return at !== undefined && now().getTime() - at < UNTOUCHED_MS ? "open" : "locked";
  }

  function touch(id: string, mustSave: boolean) {
    const at = now().getTime();
    touchedAt.set(id, at);
    const record = panel(id);
    if (!mustSave && at - Date.parse(record.touchedAt ?? "") < SAVE_TOUCH_MS) return;
    record.touchedAt = new Date(at).toISOString();
    save();
  }

  // Both sides are hashed with the same salt, so the comparison takes as long whatever four digits were sent.
  const rightPin = (pin: string) => saved.pin !== undefined && isPin(pin) && timingSafeEqual(hashOf(pin, saved.pin.salt), Buffer.from(saved.pin.hash, "hex"));

  function open(id: string) {
    delete panel(id).wrong;
    touch(id, true);
  }

  return {
    hasPin: () => saved.pin !== undefined,
    setPin(pin) {
      if (!isPin(pin)) return false;
      const salt = randomBytes(16).toString("hex");
      saved.pin = { salt, hash: hashOf(pin, salt).toString("hex") };
      save();
      return true;
    },
    touched(id) {
      if (state(id) === "open") touch(id, false);
    },
    state,
    judge(id, pin) {
      if (saved.pin === undefined) return { ok: false, error: "no-pin" };
      const current = state(id);
      if (current === "blocked") return { ok: false, error: "pin-blocked" };
      if (current === "open") {
        touch(id, false);
        return { ok: true };
      }
      if (pin === undefined) return { ok: false, error: "locked" };
      if (rightPin(pin)) {
        open(id);
        return { ok: true };
      }
      const wrong = (panel(id).wrong ?? 0) + 1;
      panel(id).wrong = wrong;
      save();
      return { ok: false, error: wrong >= WRONG_PIN_LIMIT ? "pin-blocked" : "wrong-pin" };
    },
    unlock: open,
    forget(id) {
      touchedAt.delete(id);
      delete saved.panels[id];
      save();
    },
  };
}
