// What Tailscale on this Mac allows for remote panels (#200040228, from spike #200040186). The gateway is served
// inside the tailnet only, with `tailscale serve` — never Funnel, which would put the Mac on the public internet
// (security review #200039267). So remote access opens only when Tailscale runs and Funnel is off for every port;
// when Funnel's status cannot be read, it stays closed.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";

export type RunTailscale = (args: string[]) => Promise<string | null>;
// ready: the Mac's tailnet name, and its IPv4 address and owner's login when Tailscale says them (the access rule, #200040228).
// not-understood: Tailscale answered, but not with JSON — `said` is its first line, for the setup page.
export type TailscaleState = { kind: "no-tailscale" } | { kind: "not-understood"; said: string } | { kind: "unreadable" } | { kind: "funnel-on" } | { kind: "ready"; name: string; ip: string | null; login: string | null };

// The Mac app's CLI, else one on the PATH; STRIKE_TRIO_MONITOR_TAILSCALE lets a Dev try a second runner without it.
const APP_CLI = "/Applications/Tailscale.app/Contents/MacOS/Tailscale";
const cliPath = () => process.env.STRIKE_TRIO_MONITOR_TAILSCALE ?? (existsSync(APP_CLI) ? APP_CLI : "tailscale");

// launchd starts the runner without TERM (launch-agent.ts), and without TERM the Mac app's binary starts as the GUI,
// not the CLI: it prints "The Tailscale GUI failed to start…" and exits 0. A TERM that is not empty makes it the CLI —
// "dumb", as macOS's /bin/sh sets for itself, which is why the /usr/local/bin/tailscale wrapper works.
const asCli = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => ({ ...env, TERM: env.TERM || "dumb" });

export const tailscaleRunner =
  (cli: string, env: NodeJS.ProcessEnv): RunTailscale =>
  (args) =>
    new Promise((resolve) => execFile(cli, args, { timeout: 5000, env: asCli(env) }, (error, stdout) => resolve(error ? null : stdout)));

export const runTailscale: RunTailscale = (args) => tailscaleRunner(cliPath(), process.env)(args);

// Tailscale's JSON answers as an object; null when it did not answer or not with JSON.
export function parse(text: string | null): Record<string, unknown> | null {
  try {
    const value: unknown = text === null ? null : JSON.parse(text);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// The Mac's name in the tailnet, without the trailing dot, when Tailscale runs and is logged in.
function tailnetName(status: Record<string, unknown> | null): string | null {
  if (status?.BackendState !== "Running") return null;
  const name = String((status.Self as { DNSName?: unknown } | undefined)?.DNSName ?? "").replace(/\.$/, "");
  return name || null;
}

type Self = { UserID?: unknown; TailscaleIPs?: unknown };

const ipv4Of = (self: Self) => (Array.isArray(self.TailscaleIPs) ? self.TailscaleIPs.find((ip): ip is string => typeof ip === "string" && /^\d+\.\d+\.\d+\.\d+$/.test(ip)) : undefined) ?? null;

function loginOf(status: Record<string, unknown>, self: Self): string | null {
  const login = (status.User as Record<string, { LoginName?: unknown }> | undefined)?.[String(self.UserID)]?.LoginName;
  return typeof login === "string" && login ? login : null;
}

const firstLine = (text: string) => text.split("\n").map((line) => line.trim()).find(Boolean) ?? "";

export async function readTailscale(run: RunTailscale): Promise<TailscaleState> {
  const answer = await run(["status", "--json"]);
  const status = parse(answer);
  if (answer !== null && !status) return { kind: "not-understood", said: firstLine(answer) };
  const name = tailnetName(status);
  if (!name) return { kind: "no-tailscale" };
  const serve = parse(await run(["funnel", "status", "--json"]));
  if (!serve) return { kind: "unreadable" };
  const funnel = Object.values((serve.AllowFunnel as Record<string, unknown> | undefined) ?? {}).some((on) => on === true);
  if (funnel) return { kind: "funnel-on" };
  const self = ((status as Record<string, unknown>).Self ?? {}) as Self;
  return { kind: "ready", name, ip: ipv4Of(self), login: loginOf(status as Record<string, unknown>, self) };
}

export async function serveTailnetOnly(run: RunTailscale, port: number): Promise<boolean> {
  return (await run(["serve", "--bg", "--https=443", `http://127.0.0.1:${port}`])) !== null;
}

// The device in the tailnet with this address (#200040230): what Tailscale calls it, to name a remote panel.
export type Peer = { name: string; tailnetName: string };
type PeerStatus = { HostName?: unknown; DNSName?: unknown; TailscaleIPs?: unknown };

export async function peerAt(run: RunTailscale, ip: string): Promise<Peer | null> {
  const peers = Object.values(((parse(await run(["status", "--json"]))?.Peer ?? {}) as Record<string, PeerStatus>));
  const peer = peers.find((p) => Array.isArray(p.TailscaleIPs) && p.TailscaleIPs.includes(ip));
  const tailnetName = String(peer?.DNSName ?? "").replace(/\.$/, "");
  if (!peer || !tailnetName) return null;
  return { name: typeof peer.HostName === "string" && peer.HostName ? peer.HostName : tailnetName.split(".")[0]!, tailnetName };
}

// Turning remote access off (#200040230): `serve --bg` outlives the runner, so the runner removes its own entry —
// "/" on 443 to its gateway — and only that; whatever else the PM serves stays.
export type StopServing = "stopped" | "not-serving" | "failed";

export async function stopServingGateway(run: RunTailscale, port: number): Promise<StopServing> {
  const serve = parse(await run(["serve", "status", "--json"]));
  if (!serve) return "failed";
  const web = Object.entries((serve.Web ?? {}) as Record<string, { Handlers?: Record<string, { Proxy?: unknown }> }>);
  const ours = web.some(([host, { Handlers }]) => host.endsWith(":443") && Handlers?.["/"]?.Proxy === `http://127.0.0.1:${port}`);
  if (!ours) return "not-serving";
  return (await run(["serve", "--https=443", "--set-path=/", "off"])) === null ? "failed" : "stopped";
}
