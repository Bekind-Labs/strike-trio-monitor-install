// Watches the USB cable (#200039282). main.ts calls tick() every ~2 s (spike #200039281):
//   - unplugging wipes `adb reverse`, so it is re-applied whenever a device is attached without it;
//   - the monitor is opened on a device with the pairing token after "#", so the token travels over the cable
//     only and never over HTTP;
//   - a locked phone does not load that page (#200039314), so the watch waits for the phone to be unlocked,
//     and if an earlier attempt was never confirmed, it opens the monitor again the moment the phone unlocks.
// Several devices can be plugged in at once (#200039625, the Flip and the R1): each gets its own `adb -s`,
// and the monitor opens once per start-up of each device, so an R1 that restarts to an empty screen gets
// it back, while unplugging one device or restarting the runner leaves the other alone. Every connected
// device is also told to keep its screen on while plugged in — both are desk panels — once per start-up.
// After that, the panel opens again whenever the device is left with nothing on screen (#200039641): the R1's
// launcher is disabled, so a back press that closes the browser leaves Android's fallback home ("Device is
// starting…"). Any real app in front — Settings, the Flip's home screen — is left alone.
// Once the panel is open, every tick also lets keepFullScreen look at it (#200039663: the R1's Jelly leaves full
// screen with its keyboard up on every load of the panel; r1-full-screen.ts).
// The R1 panel app (#200039770): an R1 with the app gets the panel in the app, opened as its home with the pairing
// address — never in a browser. A device with neither the app nor Chrome is an R1 not set up yet: the runner
// installs the app there (r1-app.ts) and then opens it; if that fails, the setup page says why and nothing opens.
// The app is the R1's home and keeps itself full screen, so the empty-screen reopen and keepFullScreen leave an
// R1 with the app alone; they stay for an R1 still on Jelly.
import { execFile } from "node:child_process";
import type { PairingStore } from "./pairing-store.ts";
import { R1_APP, type InstallR1App } from "./r1-app.ts";
import type { AdbState, PairingState } from "./server.ts";

export type AdbResult = { ok: boolean; stdout: string; stderr: string; missing?: boolean };
// timeoutMs: this call's own time limit, for the few that take longer than a question (an install, #200039770).
export type AdbCallOptions = { timeoutMs?: number };
export type RunAdb = (args: string[], options?: AdbCallOptions) => Promise<AdbResult>;

export type AdbWatch = {
  tick(): Promise<void>;
  // r1App: why the R1 panel app could not be installed on a device plugged in now, or null.
  status(): { adb: AdbState; pairing: PairingState; r1App: string | null };
  rePair(): void;
};

type Listed = { serial: string; state: string };

// `adb devices` prints a header, then "<serial>\t<state>" per device (device, unauthorized, offline, ...).
function devicesFrom(result: AdbResult): Listed[] {
  if (!result.ok) return [];
  return result.stdout.split("\n").flatMap((line) => {
    const match = /^(\S+)\t(\S+)$/.exec(line.trim());
    return match ? [{ serial: match[1], state: match[2] }] : [];
  });
}

function stateOf(devices: Listed[]): AdbState {
  if (devices.some(({ state }) => state === "device")) return "device";
  if (devices.some(({ state }) => state === "unauthorized")) return "unauthorized";
  return "none";
}

// `dumpsys deviceidle` prints "mScreenLocked=true|false" (Android 10+, checked on One UI 6 / Android 16).
// null = the phone did not say; the watch then behaves as if it were unlocked, as it did before.
function lockedFrom(result: AdbResult): boolean | null {
  const match = /mScreenLocked=(true|false)/.exec(result.stdout);
  return result.ok && match ? match[1] === "true" : null;
}

// `am start` can exit 0 and still print "Error: ..." (no browser, intent not resolved).
const started = (result: AdbResult) => result.ok && !/\bError\b/.test(result.stdout + result.stderr);
const noSuchApp = (result: AdbResult) => /unable to resolve Intent/.test(result.stdout + result.stderr);

// The activity in front, from `dumpsys activity activities`: the Flip (One UI) prints topResumedActivity,
// LineageOS prints mResumedActivity. The first resumed line is the one in front. Nothing open = the fallback
// home Android shows when no launcher is enabled; a dump without a resumed line counts as something open.
function nothingOpenFrom(result: AdbResult): boolean {
  const front = /ResumedActivity[:=]\s*ActivityRecord\{([^}]*)\}/.exec(result.stdout);
  return result.ok && front !== null && /\/\S*FallbackHome\b/.test(front[1]);
}

// A device that ignores the page stays on the fallback home; it is asked again only after this long.
const REOPEN_GAP_MS = 30_000;
// A failed install of the R1 app (no network, repo not published yet) is tried again only after this long.
const INSTALL_RETRY_MS = 60_000;

const APP_ACTIVITY = `${R1_APP}/.MainActivity`;
const hasAppFrom = (result: AdbResult) => result.ok && result.stdout.includes("package:");
// Only an R1 gets the app installed and made home: any other device without Chrome keeps its own launcher.
// The R1 names itself in its vendor properties, which a LineageOS GSI leaves as they are (ro.product.model is the GSI's).
const propOf = (result: AdbResult) => (result.ok ? result.stdout.trim().toLowerCase() : "");

// What the watch remembers about a device while it stays plugged in: which start-up of it this is
// (a new boot id after every restart), whether it is an R1 (read with the boot id), whether it was locked on the last tick, when the panel was last
// reopened on an empty screen (null once a real app has been seen in front since), whether the panel app is on it
// (looked at when the device is first seen — a restarted runner too — and again on each open), and the last failed
// install of the app: when, and why.
type Seen = { boot: string; r1: boolean; seenLocked: boolean; reopenedAt: number | null; app: boolean; installFailed: { at: number; why: string } | null };

const noInstaller: InstallR1App = async () => "This runner cannot install the R1 app.";

export function createAdbWatch({
  run,
  port,
  pairing,
  now = Date.now,
  keepFullScreen,
  installR1App = noInstaller,
}: {
  run: RunAdb;
  port: number;
  pairing: PairingStore;
  now?: () => number;
  keepFullScreen?: (serial: string) => Promise<void>;
  installR1App?: InstallR1App;
}): AdbWatch {
  const mapping = `tcp:${port}`;
  let adb: AdbState = "none";
  const seen = new Map<string, Seen>();
  // The start-up each device was last told to keep its screen on; kept across unplugging.
  const keptOn = new Map<string, string>();

  async function ensureReverse(on: RunAdb): Promise<boolean> {
    const list = await on(["reverse", "--list"]);
    if (list.ok && list.stdout.includes(mapping)) return true;
    return (await on(["reverse", mapping, mapping])).ok;
  }

  async function bootOf(on: RunAdb): Promise<string> {
    const result = await on(["shell", "cat", "/proc/sys/kernel/random/boot_id"]);
    return (result.ok && result.stdout.trim()) || "unknown";
  }

  const hasApp = async (on: RunAdb) => hasAppFrom(await on(["shell", "pm", "path", R1_APP]));
  const isR1 = async (on: RunAdb) =>
    propOf(await on(["shell", "getprop", "ro.product.vendor.manufacturer"])) === "rabbit" && propOf(await on(["shell", "getprop", "ro.product.vendor.model"])) === "r1";

  async function openMonitor(on: RunAdb, device: Seen): Promise<boolean> {
    // adb shell joins its arguments into one remote shell line: quote the URL so the shell keeps it whole.
    const url = `'http://localhost:${port}/#pair=${pairing.token()}'`;
    // As home (HOME action and category): it always reaches the panel on screen, never a hidden second one (#200039768).
    const inApp = ["shell", "am", "start", "-a", "android.intent.action.MAIN", "-c", "android.intent.category.HOME", "-n", APP_ACTIVITY, "--es", "url", url];
    device.app = await hasApp(on);
    if (device.app) return started(await on(inApp));
    // Chrome next — the Flip keeps the monitor there. Any failure but a missing Chrome is tried again on the next
    // tick, never in a different browser.
    const view = ["shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", url];
    const inChrome = await on([...view, "com.android.chrome"]);
    if (started(inChrome)) return true;
    if (!noSuchApp(inChrome)) return false;
    // Another device without Chrome gets its own browser, as before the app.
    if (!device.r1) return started(await on(view));
    if (!(await installApp(on, device))) return false;
    device.app = true;
    return started(await on(inApp));
  }

  async function installApp(on: RunAdb, device: Seen): Promise<boolean> {
    if (device.installFailed && now() - device.installFailed.at < INSTALL_RETRY_MS) return false;
    const why = await installR1App(on);
    device.installFailed = why === null ? null : { at: now(), why };
    return why === null;
  }

  async function reopenOnEmptyScreen(on: RunAdb, device: Seen) {
    if (!nothingOpenFrom(await on(["shell", "dumpsys", "activity", "activities"]))) {
      device.reopenedAt = null;
      return;
    }
    if (device.reopenedAt !== null && now() - device.reopenedAt < REOPEN_GAP_MS) return;
    device.reopenedAt = now();
    await openMonitor(on, device);
  }

  async function tickDevice(serial: string) {
    const on: RunAdb = (args, options) => run(["-s", serial, ...args], options);
    if (!(await ensureReverse(on))) return;
    let device = seen.get(serial);
    if (!device) seen.set(serial, (device = { boot: await bootOf(on), r1: await isR1(on), seenLocked: false, reopenedAt: null, app: await hasApp(on), installFailed: null }));
    if (keptOn.get(serial) !== device.boot) {
      keptOn.set(serial, device.boot);
      // The setting stays on the device; whether it took or not, the panel still opens.
      await on(["shell", "svc", "power", "stayon", "usb"]);
    }
    const openedThisBoot = pairing.openedOn(serial) === device.boot;
    const locked = lockedFrom(await on(["shell", "dumpsys", "deviceidle"]));
    const justUnlocked = device.seenLocked && locked === false;
    device.seenLocked = locked === true;
    if (locked === true) return;
    if (!openedThisBoot || (justUnlocked && !pairing.confirmed())) {
      if (await openMonitor(on, device)) pairing.markOpenedOn(serial, device.boot);
      return;
    }
    if (device.app) return;
    await reopenOnEmptyScreen(on, device);
    await keepFullScreen?.(serial);
  }

  return {
    async tick() {
      const listed = await run(["devices"]);
      const devices = devicesFrom(listed);
      adb = listed.missing ? "no-adb" : stateOf(devices);
      const ready = devices.filter(({ state }) => state === "device").map(({ serial }) => serial);
      // A device that left (unplugged, restarting, offline) is looked at afresh when it comes back.
      for (const serial of seen.keys()) if (!ready.includes(serial)) seen.delete(serial);
      for (const serial of ready) await tickDevice(serial);
    },
    status: () => ({
      adb,
      pairing: pairing.confirmed() ? "paired" : pairing.delivered() ? "sent" : "waiting",
      r1App: [...seen.values()].map(({ installFailed }) => installFailed?.why).find(Boolean) ?? null,
    }),
    rePair: () => pairing.rotate(),
  };
}

// Runs the adb program at `path`. A hung adb must not stall the watch, so each call has a time limit.
const ADB_TIMEOUT_MS = 4000;
export function adbAt(path: string): RunAdb {
  return (args, { timeoutMs = ADB_TIMEOUT_MS } = {}) =>
    new Promise((resolve) => {
      execFile(path, args, { timeout: timeoutMs }, (error, stdout, stderr) => {
        const missing = (error as NodeJS.ErrnoException | null)?.code === "ENOENT";
        resolve({ ok: !error, stdout: String(stdout), stderr: String(stderr), ...(missing ? { missing } : {}) });
      });
    });
}
