// Tailscale on the R1 (#200040226, from spike #200040211): an R1 with the panel app on the cable gets Tailscale's
// official Android app, pinned by version and SHA-256, so the panel can later reach this Mac without the cable.
// Everything the R1 would ask on its small screen is set over the cable instead: the notification permission, the
// VPN permission (an appop, so no dialog), and Tailscale as the Always-on VPN without lockdown — with that, the VPN
// was up 6 s after a cable-less boot in the spike; without it, it never came back.
// F-Droid's build has the same package name and another key, so neither can update the other: a Tailscale signed
// with any key but the official one is left as it is, and the setup page says so. Signing in is the next story.
// An answer of null is success; anything else is why it did not happen, for the setup page.
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunAdb } from "./adb-watch.ts";
import { adbSaid } from "./adb-said.ts";
import { signerCertificates } from "./apk-signers.ts";

export const TAILSCALE_APP = "com.tailscale.ipn";
export const TAILSCALE_VERSION = "1.106.5";
export const TAILSCALE_DOWNLOAD = `https://pkgs.tailscale.com/stable/tailscale-android-universal-${TAILSCALE_VERSION}.apk`;
// The SHA-256 pkgs.tailscale.com publishes next to the APK (…apk.sha256), checked against the file on 2026-12-13.
export const TAILSCALE_APK_SHA256 = "ce73d191002a293c4587c6aaf54574f321b37728b6ce491bcee6bfaeb9f98dfe";
// Tailscale's release certificate, read from that APK (apk-signers.ts); the official build on Heewon's R1 carries it.
export const TAILSCALE_CERT_SHA256 = "5cdb295551bfe1a087fed6acda07141c6c929fa7c29bd273a7092813acc434bf";

// The APK is ~108 MB: pulling it took 3 s over USB, a fresh install takes longer while Android compiles it.
const INSTALL_TIMEOUT_MS = 300_000;
const PULL_TIMEOUT_MS = 120_000;
const DOWNLOAD_TIMEOUT_MS = 300_000;

export type SetUpTailscale = (on: RunAdb) => Promise<string | null>;

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

// What the R1 is told, each with what to say if it refuses.
const SETTINGS: [string[], string][] = [
  [["shell", "pm", "grant", TAILSCALE_APP, "android.permission.POST_NOTIFICATIONS"], "its notification permission"],
  [["shell", "appops", "set", TAILSCALE_APP, "ACTIVATE_VPN", "allow"], "its VPN permission"],
  [["shell", "settings", "put", "secure", "always_on_vpn_app", TAILSCALE_APP], "it as the Always-on VPN"],
  [["shell", "settings", "put", "secure", "always_on_vpn_lockdown", "0"], "the Always-on VPN without lockdown"],
];

async function inTempDir<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "r1-tailscale-"));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function createTailscaleSetup({
  download,
  apkSha256 = TAILSCALE_APK_SHA256,
  officialCert = TAILSCALE_CERT_SHA256,
}: {
  download: () => Promise<Uint8Array>;
  apkSha256?: string;
  officialCert?: string;
}): SetUpTailscale {
  // The Tailscale on the R1 is read back over the cable to see whose key signed it: null when it is the official one.
  async function notOfficial(on: RunAdb, path: string): Promise<string | null> {
    const signers = await inTempDir(async (dir) => {
      const file = join(dir, "tailscale.apk");
      const pulled = await on(["pull", path, file], { timeoutMs: PULL_TIMEOUT_MS });
      return pulled.ok ? signerCertificates(await readFile(file)) : null;
    });
    if (signers === null) return "Could not read the Tailscale app on this R1 to see which build it is.";
    if (signers.length > 0 && signers.every((cert) => cert === officialCert)) return null;
    const dump = await on(["shell", "dumpsys", "package", TAILSCALE_APP]);
    const version = /versionName=(\S+)/.exec(dump.stdout)?.[1];
    return `Tailscale${version ? ` ${version}` : ""} on this R1 is not Tailscale's official build (F-Droid's, for example). The runner only manages the official build, so it left this one as it is.`;
  }

  async function install(on: RunAdb): Promise<string | null> {
    let apk: Uint8Array;
    try {
      apk = await download();
    } catch (error) {
      return `Could not download Tailscale from pkgs.tailscale.com (${error instanceof Error ? error.message : String(error)}).`;
    }
    if (sha256(apk) !== apkSha256) return "The Tailscale download did not match the pinned version, so it was not installed.";
    return inTempDir(async (dir) => {
      const file = join(dir, "tailscale.apk");
      await writeFile(file, apk);
      // -g grants its runtime permissions with no prompt on the R1.
      const installed = await on(["install", "-r", "-g", file], { timeoutMs: INSTALL_TIMEOUT_MS });
      return installed.ok && /\bSuccess\b/.test(installed.stdout) ? null : `adb could not install Tailscale: ${adbSaid(installed)}`;
    });
  }

  return async (on) => {
    const path = await on(["shell", "pm", "path", TAILSCALE_APP]);
    const found = path.ok ? /^package:(\S+)/m.exec(path.stdout)?.[1] : undefined;
    const why = found ? await notOfficial(on, found) : await install(on);
    if (why) return why;
    for (const [args, what] of SETTINGS) {
      const answer = await on(args);
      if (!answer.ok) return `Tailscale is installed, but the R1 refused ${what}: ${adbSaid(answer)}`;
    }
    return null;
  };
}

// The pinned APK, fetched only when an R1 has no Tailscale yet.
export async function downloadTailscale(): Promise<Uint8Array> {
  const response = await fetch(TAILSCALE_DOWNLOAD, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}
