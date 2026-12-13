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
// The R1 panel app (#200039770): an R1 with the app gets the panel in the app, opened with the pairing address —
// never in a browser. It opens over whatever is home (the R1 Apps launcher, #200040208), or is home itself. A device with neither the app nor Chrome is an R1 not set up yet: the runner
// installs the app there (r1-app.ts) and then opens it; if that fails, the setup page says why and nothing opens.
// The app keeps itself full screen, and on an R1 with the app, going home to the launcher is leaving the panel on
// purpose, so the empty-screen reopen and keepFullScreen leave an R1 with the app alone; they stay for an R1 still on Jelly.
// Tailscale (#200040226, #200040227): once an R1 has the app and its panel is open, the watch hands it to
// r1-tailscale-watch.ts, which sets Tailscale up over the cable and reads whether it is signed in; signInR1 — the setup
// page's button — signs that R1 in from the Mac.
// Remote pairing (#200040229): an R1 signed in to Tailscale is paired for remote use with a claim (r1-remote-pairing.ts),
// only when its app can trade one: the app's versionCode is read with whether it is there, and an older app keeps the
// token; while remote access is open its line on the setup page says to update it (appTooOld).
import { execFile } from "node:child_process";
import type { PairingStore } from "./pairing-store.ts";
import { R1_APP, R1_APP_FIRST_CLAIMING, type InstallR1App } from "./r1-app.ts";
import type { RemotePairing } from "./remote-access.ts";
import type { R1SignIn } from "./r1-sign-in.ts";
import type { SetUpTailscale } from "./r1-tailscale.ts";
import { createR1Pairing } from "./r1-remote-pairing.ts";
import { appVersionFrom, devicesFrom, hasAppFrom, lockedFrom, modelFrom, noSuchApp, nothingOpenFrom, propOf, started, stateOf, type Listed } from "./adb-reads.ts";
import { createR1TailscaleWatch } from "./r1-tailscale-watch.ts";
import type { AdbState, LockedPanel, PairingState, PanelOnCable } from "./server.ts";

export type AdbResult = { ok: boolean; stdout: string; stderr: string; missing?: boolean };
// timeoutMs: this call's own time limit, for the few that take longer than a question (an install, #200039770).
export type AdbCallOptions = { timeoutMs?: number };
export type RunAdb = (args: string[], options?: AdbCallOptions) => Promise<AdbResult>;

export type AdbWatch = {
  tick(): Promise<void>;
  // r1App: why the R1 panel app could not be installed on a device plugged in now, or null.
  // panels: every device on the cable that is ready or waiting for Allow (#200039962).
  // locked: each ready device that was locked on the last tick, and whether the panel app is on it (#200039964).
  status(): { adb: AdbState; pairing: PairingState; r1App: string | null; panels: PanelOnCable[]; locked: LockedPanel[] };
  rePair(): void;
  signInR1(serial: string): Promise<void>;
};

// A device that ignores the page stays on the fallback home; it is asked again only after this long.
const REOPEN_GAP_MS = 30_000;
// A failed install of the R1 app (no network, repo not published yet) is tried again only after this long.
const INSTALL_RETRY_MS = 60_000;

const APP_ACTIVITY = `${R1_APP}/.MainActivity`;

// What the watch remembers about a device while it stays plugged in: which start-up of it this is
// (a new boot id after every restart), whether it is an R1 (read with the boot id) and otherwise its model, whether it was locked on the last tick, when the panel was last
// reopened on an empty screen (null once a real app has been seen in front since), whether the panel app is on it
// (looked at when the device is first seen — a restarted runner too — and again on each open) and its versionCode
// (null: not there, or it did not say), and the last failed
// install of the app: when, and why.
type Seen = { boot: string; r1: boolean; model: string | null; seenLocked: boolean; reopenedAt: number | null; app: boolean; appVersion: number | null; installFailed: { at: number; why: string } | null };

const noInstaller: InstallR1App = async () => "This runner cannot install the R1 app.";
const noTailscale: SetUpTailscale = async () => null;

export function createAdbWatch({
  run,
  port,
  pairing,
  now = Date.now,
  keepFullScreen,
  installR1App = noInstaller,
  setUpTailscale = noTailscale,
  r1SignIn,
  remotePairing,
}: {
  run: RunAdb;
  port: number;
  pairing: PairingStore;
  now?: () => number;
  keepFullScreen?: (serial: string) => Promise<void>;
  installR1App?: InstallR1App;
  setUpTailscale?: SetUpTailscale;
  r1SignIn?: R1SignIn;
  remotePairing?: RemotePairing;
}): AdbWatch {
  const mapping = `tcp:${port}`;
  let adb: AdbState = "none";
  // What `adb devices` listed on the last tick, for the setup page's PANELS (#200039962).
  let listed: Listed[] = [];
  const seen = new Map<string, Seen>();
  // The start-up each device was last told to keep its screen on; kept across unplugging.
  const keptOn = new Map<string, string>();
  const r1Tailscale = createR1TailscaleWatch({ setUp: setUpTailscale, r1SignIn, now });
  // adb shell joins its arguments into one remote shell line: quote the URL so the shell keeps it whole.
  const quoted = (url: string) => `'${url}'`;
  const appClaims = (serial: string) => (seen.get(serial)?.appVersion ?? 0) >= R1_APP_FIRST_CLAIMING;
  const r1Pairing = createR1Pairing({ remotePairing, signedIn: (serial) => r1Tailscale.lineOf(serial).tailnet?.state === "signed-in", appClaims, port, token: pairing.token, now });
  const tokenUrl = () => quoted(`http://localhost:${port}/#pair=${pairing.token()}`);
  // What the app is opened with: on an R1, a claim, the plain address or the token (r1-remote-pairing.ts).
  const appUrl = (serial: string, device: Seen) => (device.r1 ? quoted(r1Pairing.addressFor(serial)) : tokenUrl());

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
  async function lookAtApp(on: RunAdb, device: Pick<Seen, "app" | "appVersion">) {
    device.app = await hasApp(on);
    device.appVersion = device.app ? appVersionFrom(await on(["shell", "dumpsys", "package", R1_APP])) : null;
  }
  const isR1 = async (on: RunAdb) =>
    propOf(await on(["shell", "getprop", "ro.product.vendor.manufacturer"])) === "rabbit" && propOf(await on(["shell", "getprop", "ro.product.vendor.model"])) === "r1";

  const inApp = (url: string) => ["shell", "am", "start", "-a", "android.intent.action.MAIN", "-n", APP_ACTIVITY, "--es", "url", url];

  async function openMonitor(serial: string, on: RunAdb, device: Seen): Promise<boolean> {
    const url = tokenUrl();
    // By its component, not as home (#200040208): it opens over the R1 Apps launcher, and going home returns there.
    // The app is singleTask, so this brings back the one panel; on an R1 where the panel is home, the app hands the
    // launch to its home panel itself (MainActivity.forwardedToHome, #200039768), so there is still one panel.
    await lookAtApp(on, device);
    if (device.app) return started(await on(inApp(appUrl(serial, device))));
    // Chrome next — the Flip keeps the monitor there. Any failure but a missing Chrome is tried again on the next
    // tick, never in a different browser.
    const view = ["shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", url];
    const inChrome = await on([...view, "com.android.chrome"]);
    if (started(inChrome)) return true;
    if (!noSuchApp(inChrome)) return false;
    // Another device without Chrome gets its own browser, as before the app.
    if (!device.r1) return started(await on(view));
    if (!(await installApp(on, device))) return false;
    await lookAtApp(on, device);
    if (!device.app) return false;
    return started(await on(inApp(appUrl(serial, device))));
  }

  async function installApp(on: RunAdb, device: Seen): Promise<boolean> {
    if (device.installFailed && now() - device.installFailed.at < INSTALL_RETRY_MS) return false;
    const why = await installR1App(on);
    device.installFailed = why === null ? null : { at: now(), why };
    return why === null;
  }

  async function reopenOnEmptyScreen(serial: string, on: RunAdb, device: Seen) {
    if (!nothingOpenFrom(await on(["shell", "dumpsys", "activity", "activities"]))) {
      device.reopenedAt = null;
      return;
    }
    if (device.reopenedAt !== null && now() - device.reopenedAt < REOPEN_GAP_MS) return;
    device.reopenedAt = now();
    await openMonitor(serial, on, device);
  }

  async function handClaim(serial: string, on: RunAdb) {
    const claim = r1Pairing.claimDue(serial);
    if (claim !== null) await on(inApp(quoted(claim)));
  }

  const scoped = (serial: string): RunAdb => (args, options) => run(["-s", serial, ...args], options);

  async function signInR1(serial: string) {
    if (seen.get(serial)?.r1) await r1Tailscale.signIn(serial, scoped(serial));
  }

  async function firstLook(on: RunAdb): Promise<Seen> {
    const boot = await bootOf(on);
    const r1 = await isR1(on);
    // The R1 runs a GSI whose ro.product.model is the GSI's, so it is named by its vendor alone.
    const model = r1 ? null : modelFrom(await on(["shell", "getprop", "ro.product.model"]));
    const app = { app: false, appVersion: null as number | null };
    await lookAtApp(on, app);
    return { boot, r1, model, seenLocked: false, reopenedAt: null, ...app, installFailed: null };
  }

  // A device that is ready or waiting for Allow; one that has not allowed this Mac cannot be read, so it has no model.
  const panelOf = ({ serial, state }: Listed): PanelOnCable => {
    const device = state === "device" ? seen.get(serial) : undefined;
    const appTooOld = device?.r1 && device.app && r1Pairing.claimable() && !appClaims(serial);
    return { serial, adb: state as PanelOnCable["adb"], r1: device?.r1 ?? false, model: device?.model ?? null, ...(device ? r1Tailscale.lineOf(serial) : {}), ...(appTooOld ? { appTooOld } : {}) };
  };

  async function tickDevice(serial: string) {
    const on = scoped(serial);
    if (!(await ensureReverse(on))) return;
    let device = seen.get(serial);
    if (!device) seen.set(serial, (device = await firstLook(on)));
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
      // Whether it is signed in decides between a claim and the token, so it is read before the first open.
      if (device.r1 && device.app && r1Pairing.claimable()) await r1Tailscale.tick(serial, on, device.boot);
      if (await openMonitor(serial, on, device)) pairing.markOpenedOn(serial, device.boot);
      return;
    }
    if (device.app) {
      if (device.r1) await r1Tailscale.tick(serial, on, device.boot);
      if (device.r1) await handClaim(serial, on);
      return;
    }
    await reopenOnEmptyScreen(serial, on, device);
    await keepFullScreen?.(serial);
  }

  return {
    async tick() {
      const answer = await run(["devices"]);
      const devices = devicesFrom(answer);
      adb = answer.missing ? "no-adb" : stateOf(devices);
      listed = devices.filter(({ state }) => state === "device" || state === "unauthorized");
      const ready = devices.filter(({ state }) => state === "device").map(({ serial }) => serial);
      // A device that left (unplugged, restarting, offline) is looked at afresh when it comes back.
      for (const serial of seen.keys()) if (!ready.includes(serial)) seen.delete(serial);
      for (const serial of ready) await tickDevice(serial);
    },
    status: () => ({
      adb,
      pairing: pairing.confirmed() ? "paired" : pairing.delivered() ? "sent" : "waiting",
      r1App: [...seen.values()].map(({ installFailed }) => installFailed?.why).find(Boolean) ?? null,
      panels: listed.map(panelOf),
      locked: [...seen].filter(([, { seenLocked }]) => seenLocked).map(([serial, { app }]) => ({ serial, app })),
    }),
    rePair: () => pairing.rotate(),
    signInR1,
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
