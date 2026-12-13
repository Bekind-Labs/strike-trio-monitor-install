// Signing the R1 in to Tailscale from the Mac (#200040227, from spike #200040211): the R1 has no Chrome, so nothing is
// typed on it. Its state is read over the cable — its Tailscale address on its VPN interface — and looked up among this
// Mac's tailnet peers, which also give its name and when its key expires. Signing in presses Tailscale's "Log in" on the
// R1, reads the sign-in link LineageOS's Jelly browser opened (`dumpsys activity`), and opens that link in the Mac's
// browser. No auth keys: they would be typed on the R1 or passed as adb arguments.
// The sign-in link is never shown, logged or put in an answer.
import { execFile } from "node:child_process";
import type { RunAdb } from "./adb-watch.ts";
import { adbSaid } from "./adb-said.ts";
import { R1_APP } from "./r1-app.ts";
import { TAILSCALE_APP, type SetUpTailscale } from "./r1-tailscale.ts";
import { parse, type RunTailscale } from "./tailscale.ts";

// signed-in: in this Mac's tailnet — its MagicDNS name and its key's expiry (null: expiry turned off for it).
// other-tailnet: the R1 is signed in, but this Mac's tailnet has no such peer (an R1 handed over from another PM).
// mac-unknown: the R1 is signed in, and this Mac's Tailscale is not running, so which tailnet cannot be told.
export type R1Tailnet = { state: "signed-out" } | { state: "signed-in"; name: string; expires: string | null; expiresSoon: boolean } | { state: "other-tailnet" } | { state: "mac-unknown" };

// read: null when the R1 could not be read. signIn: null when the link was opened on the Mac, else why not.
export type R1SignIn = { read(on: RunAdb): Promise<R1Tailnet | null>; signIn(on: RunAdb, now: R1Tailnet | null): Promise<string | null> };

// A key that expires sooner than this asks to sign in again (#200040227); Tailscale's default is 180 days.
const RENEW_BEFORE_MS = 14 * 86_400_000;

// Tailscale's addresses are in 100.64.0.0/10, on the VPN's tun interface (tun1 on Heewon's R1).
const TAILSCALE_ADDRESS = /inet (100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3})\/\d+[^\n]*\btun\d+/;

// The sign-in link Tailscale hands the browser; only one that appears after the press is opened, never one left in the
// R1's recent tasks from an earlier sign-in.
const SIGN_IN_LINK = /https:\/\/login\.tailscale\.com\/a\/[0-9A-Za-z]+/g;
// Tailscale's buttons on the way to its sign-in, as uiautomator names them: the first launch shows "Get Started".
const LOG_IN = /^(?:log in|sign in)$/i;
const GET_STARTED = /^get started$/i;
// Each look at the R1's screen takes ~3 s (uiautomator dump, measured on Heewon's R1), so this is about half a minute.
const LOOKS = 8;
const LOOK_GAP_MS = 1000;
const DUMP_TIMEOUT_MS = 15_000;
const JELLY = "org.lineageos.jelly";

const linksIn = (text: string) => new Set(text.match(SIGN_IN_LINK) ?? []);

// The centre of the first node whose text matches, from a uiautomator dump.
function centreOf(dump: string, text: RegExp): [number, number] | null {
  for (const match of dump.matchAll(/<node\b[^>]*>/g)) {
    const label = /\btext="([^"]*)"/.exec(match[0])?.[1];
    const box = /\bbounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(match[0]);
    if (label === undefined || !box || !text.test(label.trim())) continue;
    const [x1, y1, x2, y2] = box.slice(1).map(Number);
    return [Math.round((x1 + x2) / 2), Math.round((y1 + y2) / 2)];
  }
  return null;
}

export const openInMacBrowser = (url: string) => new Promise<boolean>((resolve) => execFile("/usr/bin/open", [url], (error) => resolve(!error)));

type Peer = { DNSName?: unknown; TailscaleIPs?: unknown; KeyExpiry?: unknown };

export function createR1SignIn({
  run,
  setUp,
  openOnMac = openInMacBrowser,
  now = Date.now,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: {
  run: RunTailscale;
  setUp: SetUpTailscale;
  openOnMac?: (url: string) => Promise<boolean>;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}): R1SignIn {
  async function read(on: RunAdb): Promise<R1Tailnet | null> {
    const addresses = await on(["shell", "ip", "-4", "addr", "show"]);
    if (!addresses.ok) return null;
    const ip = TAILSCALE_ADDRESS.exec(addresses.stdout)?.[1];
    if (!ip) return { state: "signed-out" };
    const status = parse(await run(["status", "--json"]));
    if (status?.BackendState !== "Running") return { state: "mac-unknown" };
    const peers = Object.values((status.Peer ?? {}) as Record<string, Peer>);
    const peer = peers.find((p) => Array.isArray(p.TailscaleIPs) && p.TailscaleIPs.includes(ip));
    if (!peer) return { state: "other-tailnet" };
    const expires = typeof peer.KeyExpiry === "string" && peer.KeyExpiry ? peer.KeyExpiry : null;
    return { state: "signed-in", name: String(peer.DNSName ?? "").replace(/\.$/, ""), expires, expiresSoon: expires !== null && Date.parse(expires) - now() < RENEW_BEFORE_MS };
  }

  const recentLinks = async (on: RunAdb) => linksIn((await on(["shell", "dumpsys", "activity", "activities"])).stdout);

  // Presses Tailscale's way to its sign-in on the R1 until Jelly shows a link that was not there before; null if none.
  async function pressLogIn(on: RunAdb): Promise<string | null> {
    const before = await recentLinks(on);
    await on(["shell", "am", "start", "-n", `${TAILSCALE_APP}/.MainActivity`]);
    for (let look = 0; look < LOOKS; look++) {
      const fresh = [...(await recentLinks(on))].find((link) => !before.has(link));
      if (fresh) return fresh;
      const screen = (await on(["exec-out", "uiautomator", "dump", "/dev/tty"], { timeoutMs: DUMP_TIMEOUT_MS })).stdout;
      const button = centreOf(screen, LOG_IN) ?? centreOf(screen, GET_STARTED);
      if (button) await on(["shell", "input", "tap", String(button[0]), String(button[1])]);
      await wait(LOOK_GAP_MS);
    }
    return null;
  }

  // Jelly is closed and the panel brought back over Tailscale, whatever happened.
  async function backToPanel(on: RunAdb) {
    await on(["shell", "am", "force-stop", JELLY]);
    await on(["shell", "am", "start", "-n", `${R1_APP}/.MainActivity`]);
  }

  async function signIn(on: RunAdb, current: R1Tailnet | null): Promise<string | null> {
    // Signed in anywhere (another tailnet, or a key about to expire): its Tailscale data is cleared, which signs it out,
    // and the grants are set again. Always-on VPN is a system setting, so it stays.
    if (current && current.state !== "signed-out") {
      const cleared = await on(["shell", "pm", "clear", TAILSCALE_APP]);
      if (!cleared.ok || !/\bSuccess\b/.test(cleared.stdout)) return `Could not sign the R1 out of Tailscale: ${adbSaid(cleared)}`;
      const why = await setUp(on);
      if (why) return why;
    }
    const link = await pressLogIn(on);
    const opened = link !== null && (await openOnMac(link));
    await backToPanel(on);
    if (link === null) return "The R1 did not show Tailscale's sign-in link. Press the button again; if it still does not, open Tailscale on the R1 and press Log in.";
    return opened ? null : "Could not open the sign-in page in this Mac's browser.";
  }

  return { read, signIn };
}
