// Device keys for remote panels (#200040228, from spike #200040186): each remote panel holds a key of its own, which
// the gateway (gateway.ts) trades for the runner's pairing token — that token never leaves the Mac. Only a SHA-256 hash
// of each key is kept, in <config dir>/device-keys.json (0600); the key itself is shown once, when it is minted.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type DeviceKeys = {
  mint(): string;
  knows(key: string): boolean;
  count(): number;
  find(key: string): string | null;
  list(): RemotePanel[];
  seen(id: string, at: Date, peer?: { name: string; tailnetName: string }): void;
  remove(id: string): boolean;
  // Pairing over the cable (#200040229): a one-time code for the R1 with this adb serial, which the panel app trades
  // for a key of its own (gateway.ts, POST /api/claim). Only the newest code of each R1 works, for CLAIM_TTL_MS; codes
  // stay in memory only. A claim replaces the R1's earlier key, so pairing it again never piles keys up.
  offerClaim(serial: string): string;
  claim(code: string): { id: string; key: string } | null;
  holds(serial: string): boolean;
};

export const CLAIM_TTL_MS = 300_000;

// serial: the R1 this key was paired with over the cable (#200040229); null for a key minted on the setup page.
export type RemotePanel = { id: string; serial: string | null; name: string | null; tailnetName: string | null; mintedAt: string; lastSeenAt: string | null };

// name, tailnetName: what Tailscale calls the panel, from its last request through the tailnet (#200040230).
type Device = { keyHash: string; mintedAt: string; serial?: string; name?: string; tailnetName?: string; lastSeenAt?: string };

// The panel's id on the setup page: the start of its key's hash, which says nothing about the key itself.
const idOf = (d: Device) => d.keyHash.slice(0, 16);

// Seen every couple of seconds while a panel polls: written to disk at most once a minute, or when its name changes.
const SAVE_SEEN_MS = 60_000;

const hashOf = (key: string) => createHash("sha256").update(key).digest();

const text = (value: unknown) => (typeof value === "string" && value ? { value } : null);

// Only what the runner wrote itself: a hash, and the optional fields as text.
function deviceOf(saved: Record<string, unknown>): Device | null {
  if (typeof saved?.keyHash !== "string" || !/^[0-9a-f]{64}$/.test(saved.keyHash)) return null;
  const optional = (["serial", "name", "tailnetName", "lastSeenAt"] as const).flatMap((field) => {
    const found = text(saved[field]);
    return found ? [[field, found.value]] : [];
  });
  return { keyHash: saved.keyHash, mintedAt: String(saved.mintedAt ?? ""), ...Object.fromEntries(optional) };
}

function load(file: string): Device[] {
  try {
    const saved = JSON.parse(readFileSync(file, "utf8")) as { devices?: unknown };
    return Array.isArray(saved.devices) ? saved.devices.map(deviceOf).filter((d): d is Device => d !== null) : [];
  } catch {
    return [];
  }
}

export function openDeviceKeys(dir: string, now: () => Date = () => new Date()): DeviceKeys {
  const file = join(dir, "device-keys.json");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  let devices = load(file);
  const lastSeen = new Map<string, string>();
  // The open claim of each R1, by its code's hash: looking a code up never compares the code itself.
  const claims = new Map<string, { serial: string; until: number }>();
  const newKey = () => randomBytes(32).toString("base64url");
  const hexOf = (secret: string) => hashOf(secret).toString("hex");
  const save = (next: Device[]) => {
    writeFileSync(file, JSON.stringify({ devices: next }, null, 2), { mode: 0o600 });
    chmodSync(file, 0o600); // writeFileSync's mode applies only when it creates the file
    devices = next;
  };

  // Every stored hash is compared in constant time, so how long it takes says nothing about which key is close.
  function find(key: string): string | null {
    if (!key) return null;
    const given = hashOf(key);
    const found = devices.reduce<Device | null>((hit, d) => (timingSafeEqual(Buffer.from(d.keyHash, "hex"), given) ? d : hit), null);
    return found ? idOf(found) : null;
  }

  return {
    mint() {
      const key = newKey();
      save([...devices, { keyHash: hexOf(key), mintedAt: now().toISOString() }]);
      return key;
    },
    knows: (key) => find(key) !== null,
    count: () => devices.length,
    find,
    list: () => devices.map((d) => ({ id: idOf(d), serial: d.serial ?? null, name: d.name ?? null, tailnetName: d.tailnetName ?? null, mintedAt: d.mintedAt, lastSeenAt: lastSeen.get(idOf(d)) ?? d.lastSeenAt ?? null })),
    seen(id, at, peer) {
      const device = devices.find((d) => idOf(d) === id);
      if (!device) return;
      lastSeen.set(id, at.toISOString());
      const renamed = peer !== undefined && (peer.name !== device.name || peer.tailnetName !== device.tailnetName);
      const savedRecently = at.getTime() - Date.parse(device.lastSeenAt ?? "") < SAVE_SEEN_MS;
      if (!renamed && savedRecently) return;
      save(devices.map((d) => (d === device ? { ...d, ...(peer ?? {}), lastSeenAt: at.toISOString() } : d)));
    },
    offerClaim(serial) {
      for (const [hash, open] of claims) if (open.serial === serial) claims.delete(hash);
      const code = newKey();
      claims.set(hexOf(code), { serial, until: now().getTime() + CLAIM_TTL_MS });
      return code;
    },
    claim(code) {
      if (!code) return null;
      const hash = hexOf(code);
      const open = claims.get(hash);
      claims.delete(hash);
      if (!open || now().getTime() > open.until) return null;
      const key = newKey();
      const device: Device = { keyHash: hexOf(key), mintedAt: now().toISOString(), serial: open.serial };
      for (const old of devices.filter((d) => d.serial === open.serial)) lastSeen.delete(idOf(old));
      save([...devices.filter((d) => d.serial !== open.serial), device]);
      return { id: idOf(device), key };
    },
    holds: (serial) => devices.some((d) => d.serial === serial),
    remove(id) {
      const next = devices.filter((d) => idOf(d) !== id);
      if (next.length === devices.length) return false;
      lastSeen.delete(id);
      save(next);
      return true;
    },
  };
}
