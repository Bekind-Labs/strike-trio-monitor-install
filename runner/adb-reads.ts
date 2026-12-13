// What adb answers, read for the adb watch (adb-watch.ts): pure parsers of `adb devices`, `dumpsys`, `am start`,
// `pm path` and `getprop`, each from one AdbResult. A failed call reads as "did not say", never as a crash.
import type { AdbResult } from "./adb-watch.ts";
import type { AdbState } from "./server.ts";

export type Listed = { serial: string; state: string };

// `adb devices` prints a header, then "<serial>\t<state>" per device (device, unauthorized, offline, ...).
export function devicesFrom(result: AdbResult): Listed[] {
  if (!result.ok) return [];
  return result.stdout.split("\n").flatMap((line) => {
    const match = /^(\S+)\t(\S+)$/.exec(line.trim());
    return match ? [{ serial: match[1], state: match[2] }] : [];
  });
}

export function stateOf(devices: Listed[]): AdbState {
  if (devices.some(({ state }) => state === "device")) return "device";
  if (devices.some(({ state }) => state === "unauthorized")) return "unauthorized";
  return "none";
}

// `dumpsys deviceidle` prints "mScreenLocked=true|false" (Android 10+, checked on One UI 6 / Android 16).
// null = the phone did not say; the watch then behaves as if it were unlocked, as it did before.
export function lockedFrom(result: AdbResult): boolean | null {
  const match = /mScreenLocked=(true|false)/.exec(result.stdout);
  return result.ok && match ? match[1] === "true" : null;
}

// `am start` can exit 0 and still print "Error: ..." (no browser, intent not resolved).
export const started = (result: AdbResult) => result.ok && !/\bError\b/.test(result.stdout + result.stderr);
export const noSuchApp = (result: AdbResult) => /unable to resolve Intent/.test(result.stdout + result.stderr);

// The activity in front, from `dumpsys activity activities`: the Flip (One UI) prints topResumedActivity,
// LineageOS prints mResumedActivity. The first resumed line is the one in front. Nothing open = the fallback
// home Android shows when no launcher is enabled; a dump without a resumed line counts as something open.
export function nothingOpenFrom(result: AdbResult): boolean {
  const front = /ResumedActivity[:=]\s*ActivityRecord\{([^}]*)\}/.exec(result.stdout);
  return result.ok && front !== null && /\/\S*FallbackHome\b/.test(front[1]);
}

export const hasAppFrom = (result: AdbResult) => result.ok && result.stdout.includes("package:");
// `dumpsys package <app>` prints "versionCode=4 minSdk=28 targetSdk=34" (read on Heewon's R1); null = it did not say.
export const appVersionFrom = (result: AdbResult) => {
  const match = /\bversionCode=(\d+)/.exec(result.stdout);
  return result.ok && match ? Number(match[1]) : null;
};
// Only an R1 gets the app installed and made home: any other device without Chrome keeps its own launcher.
// The R1 names itself in its vendor properties, which a LineageOS GSI leaves as they are (ro.product.model is the GSI's).
export const propOf = (result: AdbResult) => (result.ok ? result.stdout.trim().toLowerCase() : "");
// Any other device is named by its model as it gives it ("SM-F731N"), for the setup page (#200039962).
export const modelFrom = (result: AdbResult) => (result.ok && result.stdout.trim()) || null;
