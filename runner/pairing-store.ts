// The pairing token (#200039282): made once, kept in <config dir>/pairing.json (0600), handed to the
// phone over the cable only (adb-watch.ts). Re-pair rotates it — the phone holding the old one is cut off.
// "delivered" = the runner asked the phone to open the monitor with it; "confirmed" = the phone has
// actually used it. A locked phone can take the first without the second.
// "opened" (#200039625) = on which start-up (boot id) of each device the runner opened the monitor, so two
// devices sharing the token each get it once, again after they restart, but not after the runner restarts.
import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type PairingStore = {
  token(): string;
  delivered(): boolean;
  confirmed(): boolean;
  markConfirmed(): void;
  openedOn(device: string): string | null;
  markOpenedOn(device: string, boot: string): void;
  rotate(): void;
};

type Saved = { token: string; delivered: boolean; confirmed: boolean; opened: Record<string, string> };

const newToken = () => randomBytes(32).toString("base64url");

function load(file: string): Saved | null {
  try {
    const saved = JSON.parse(readFileSync(file, "utf8")) as Partial<Saved>;
    if (typeof saved.token !== "string" || !saved.token) return null;
    const opened = typeof saved.opened === "object" && saved.opened !== null ? saved.opened : {};
    return { token: saved.token, delivered: saved.delivered === true, confirmed: saved.confirmed === true, opened };
  } catch {
    return null;
  }
}

export function openPairingStore(dir: string): PairingStore {
  const file = join(dir, "pairing.json");
  mkdirSync(dir, { recursive: true, mode: 0o700 });

  const fresh = (): Saved => ({ token: newToken(), delivered: false, confirmed: false, opened: {} });
  let saved: Saved = load(file) ?? fresh();
  const save = (next: Saved) => {
    writeFileSync(file, JSON.stringify(next), { mode: 0o600 });
    chmodSync(file, 0o600); // writeFileSync's mode applies only when it creates the file
    saved = next;
  };
  save(saved);

  return {
    token: () => saved.token,
    delivered: () => saved.delivered,
    confirmed: () => saved.confirmed,
    markConfirmed: () => saved.confirmed || save({ ...saved, confirmed: true }),
    openedOn: (device) => saved.opened[device] ?? null,
    markOpenedOn: (device, boot) => save({ ...saved, delivered: true, opened: { ...saved.opened, [device]: boot } }),
    rotate: () => save(fresh()),
  };
}
