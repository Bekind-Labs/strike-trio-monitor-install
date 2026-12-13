// Remote access for panels off the cable (#200040228): the PM turns it on once on the setup page, and the runner opens
// it on each start only when Tailscale allows — running on this Mac, Funnel off everywhere (tailscale.ts). Open means
// the gateway (gateway.ts) listens on 127.0.0.1 and `tailscale serve` passes the tailnet's HTTPS to it; the runner stays
// on 127.0.0.1 and is never served itself. Funnel is checked before the switch, so its warning shows either way.
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { loadConfig, saveRemoteOff, saveRemoteOn } from "./config.ts";
import { openDeviceKeys } from "./device-keys.ts";
import { createGateway, GATEWAY_PORT } from "./gateway.ts";
import { openRemoteLock, type LockState } from "./remote-lock.ts";
import { peerAt, readTailscale, serveTailnetOnly, stopServingGateway, type RunTailscale } from "./tailscale.ts";

// A panel that came in through the tailnet this recently is remote now: it asks every couple of seconds while open.
const REMOTE_NOW_MS = 30_000;

// One remote panel on the setup page (#200040230): what the tailnet calls it, how long since it last came in
// (null: not yet), and whether it is remote now.
// serial: the R1 it was paired with over the cable (#200040229), or null for a key made on the setup page.
// lock: whether its merge, Accept and Reject run from off the cable now (remote-lock.ts, #200040231).
export type RemotePanelView = { id: string; serial: string | null; name: string | null; tailnetName: string | null; seenAgo: number | null; remote: boolean; lock: LockState };

// pinSet: the PIN for remote merge, Accept and Reject is set on this Mac (#200040231).
export type RemoteStatus = RemoteState & { panels: RemotePanelView[]; pinSet: boolean };

type RemoteState =
  | { state: "off" }
  | { state: "no-tailscale" }
  | { state: "not-understood"; said: string }
  | { state: "unreadable" }
  | { state: "funnel-on" }
  | { state: "serve-failed" }
  | { state: "port-busy"; port: number }
  | { state: "still-served" }
  | { state: "on"; address: string; ip: string | null; login: string | null };

export type RemoteAccess = {
  start(): Promise<void>;
  turnOn(): Promise<void>;
  // The link a panel opens to hold a new device key — the key after "#", shown once — or null while not open.
  mint(): string | null;
  status(): RemoteStatus;
  gatewayPort(): number | null;
  turnOff(): Promise<void>;
  remove(id: string): { name: string | null } | null;
  // The PIN for remote merge, Accept and Reject (#200040231): false when it is not four digits.
  setPin(pin: string): boolean;
  // UNLOCK and RESET on a remote panel's line: false for an id it does not know.
  unlock(id: string): boolean;
  stop(): Promise<void>;
} & RemotePairing & {
  // Whether a panel holds this key: the runner takes it on the cable too (server.ts), open or not (#200040229).
  knowsKey(key: string): boolean;
};

// Pairing an R1 for remote use over the cable (#200040229), as the adb watch asks it.
export type RemotePairing = {
  // A claim can be handed now: remote access is open.
  open(): boolean;
  // This R1 already holds a key of its own, paired over the cable.
  holds(serial: string): boolean;
  // The one-time claim address for this R1 — the Mac's tailnet address with the code after "#" — or null while not open.
  claimAddress(serial: string): string | null;
};

// gatewayPort: 8790 by default; tests give 0 for a free one.
// isMerge: whether a pending next action's id is a merge, which the lock guards (#200040231).
type Options = { configDir: string; distDir: string; runnerPort: number; token: () => string; run: RunTailscale; gatewayPort?: number; now?: () => Date; isMerge: (id: string) => boolean };

type Closed = Exclude<RemoteState, { state: "on" }>;

const close = (server: http.Server) => new Promise<void>((resolve) => server.close(() => resolve()));

function listen(server: http.Server, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => resolve(true));
  });
}

export function createRemoteAccess({ configDir, distDir, runnerPort, token, run, gatewayPort = GATEWAY_PORT, now = () => new Date(), isMerge }: Options): RemoteAccess {
  const devices = openDeviceKeys(configDir, now);
  const lock = openRemoteLock(configDir, now);
  const known = (id: string) => devices.list().some((panel) => panel.id === id);
  let tailnet: { name: string; ip: string | null; login: string | null } | null = null;
  const name = () => tailnet?.name ?? null;
  let gateway: http.Server | null = null;
  let closed: Closed = { state: "off" };
  // The tailnet address each panel last came from: Tailscale is asked for its name only when that changes.
  const addresses = new Map<string, string>();

  function seen(id: string, ip: string | null) {
    devices.seen(id, now());
    if (!ip || addresses.get(id) === ip) return;
    addresses.set(id, ip);
    void peerAt(run, ip).then((peer) => peer && devices.seen(id, now(), peer));
  }

  function panels(): RemotePanelView[] {
    return devices.list().map(({ id, serial, name, tailnetName, lastSeenAt }) => {
      const seenAgo = lastSeenAt === null ? null : now().getTime() - Date.parse(lastSeenAt);
      return { id, serial, name, tailnetName, seenAgo, remote: gateway !== null && seenAgo !== null && seenAgo < REMOTE_NOW_MS, lock: lock.state(id) };
    });
  }

  async function open(): Promise<void> {
    if (gateway) return;
    const tailscale = await readTailscale(run);
    if (tailscale.kind === "not-understood") return void (closed = { state: tailscale.kind, said: tailscale.said });
    if (tailscale.kind !== "ready") return void (closed = { state: tailscale.kind });
    if (!loadConfig(configDir).remote) return void (closed = { state: "off" });
    const server = createGateway({ runnerPort, distDir, token, devices, tailnetName: name, seen, lock, isMerge });
    if (!(await listen(server, gatewayPort))) return void (closed = { state: "port-busy", port: gatewayPort });
    if (!(await serveTailnetOnly(run, (server.address() as AddressInfo).port))) {
      await close(server);
      return void (closed = { state: "serve-failed" });
    }
    tailnet = { name: tailscale.name, ip: tailscale.ip, login: tailscale.login };
    gateway = server;
  }

  return {
    start: open,
    async turnOn() {
      saveRemoteOn(configDir);
      await open();
    },
    // A key made at the Mac starts open, as a claim over the cable does (gateway.ts).
    mint() {
      if (!gateway || !tailnet) return null;
      const key = devices.mint();
      lock.unlock(devices.find(key)!);
      return `https://${tailnet.name}/#pair=${key}`;
    },
    status: () => ({ ...(gateway && tailnet ? { state: "on", address: `https://${tailnet.name}`, ip: tailnet.ip, login: tailnet.login } : closed), panels: panels(), pinSet: lock.hasPin() }),
    setPin: (pin) => lock.setPin(pin),
    unlock(id) {
      if (!known(id)) return false;
      lock.unlock(id);
      return true;
    },
    // The switch is saved off first, so the runner stays off after a restart whatever Tailscale answers. The keys stay.
    async turnOff() {
      saveRemoteOff(configDir);
      const port = gateway ? (gateway.address() as AddressInfo).port : gatewayPort;
      if (gateway) await close(gateway);
      gateway = null;
      closed = (await stopServingGateway(run, port)) === "failed" ? { state: "still-served" } : { state: "off" };
    },
    remove(id) {
      const panel = devices.list().find((p) => p.id === id);
      if (!panel || !devices.remove(id)) return null;
      addresses.delete(id);
      lock.forget(id);
      return { name: panel.name };
    },
    open: () => gateway !== null && tailnet !== null,
    holds: (serial) => devices.holds(serial),
    claimAddress: (serial) => (gateway && tailnet ? `https://${tailnet.name}/#claim=${devices.offerClaim(serial)}` : null),
    knowsKey: (key) => devices.knows(key),
    gatewayPort: () => (gateway ? (gateway.address() as AddressInfo).port : null),
    async stop() {
      if (gateway) await close(gateway);
      gateway = null;
    },
  };
}
