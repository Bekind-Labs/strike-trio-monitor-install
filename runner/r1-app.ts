// The R1 panel app (#200039770): a fresh R1 on the cable gets the published app, signed with the one release key
// (#200039769), installed with its permissions granted and made the home app when no other app is (#200040208). The app comes from the public install
// repo, so any Mac's runner can fetch it without signing in; before anything touches the R1 the download is checked
// to carry the release certificate, so a changed file in that repo never reaches an R1.
// An answer of null is success; anything else is why it did not happen, for the setup page.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunAdb } from "./adb-watch.ts";
import { adbSaid } from "./adb-said.ts";
import { signerCertificates } from "./apk-signers.ts";

export const R1_APP = "dev.bekind.r1panel";
// The first panel app that trades a claim for a key of its own (#200040229). An older app is paired with the token.
export const R1_APP_FIRST_CLAIMING = 5;
export const R1_APP_DOWNLOAD = "https://raw.githubusercontent.com/Bekind-Labs/strike-trio-monitor-install/main/r1-panel.apk";
// The release certificate in docs/r1-release-cert.md (public), in apksigner's form: lowercase hex, no colons.
// docs/ is not in the install package, so the runner carries its own copy; a test keeps the two the same.
export const R1_RELEASE_CERT_SHA256 = "8430d4bc1a195c1c70bf17e53296da2138d4e031b0172fe33a553af84c60bdf5";

// Streaming ~21 KB over USB takes about a second; this leaves room for a slow first install.
const INSTALL_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 15_000;

export type InstallR1App = (on: RunAdb) => Promise<string | null>;

const HOME_ROLE = "android.app.role.HOME";

export function createR1AppInstaller({ download, releaseCert = R1_RELEASE_CERT_SHA256 }: { download: () => Promise<Uint8Array>; releaseCert?: string }): InstallR1App {
  return async (on) => {
    let apk: Uint8Array;
    try {
      apk = await download();
    } catch (error) {
      return `Could not download the R1 app from the install repo (${error instanceof Error ? error.message : String(error)}).`;
    }
    const signers = signerCertificates(apk);
    if (signers.length === 0 || signers.some((cert) => cert !== releaseCert)) {
      return "The downloaded R1 app is not signed with the release key, so it was not installed.";
    }
    const dir = await mkdtemp(join(tmpdir(), "r1-panel-"));
    try {
      const file = join(dir, "r1-panel.apk");
      await writeFile(file, apk);
      // -r keeps the app's storage (the pairing) on an update; -g grants its permissions with no prompt on the R1.
      const installed = await on(["install", "-r", "-g", file], { timeoutMs: INSTALL_TIMEOUT_MS });
      if (!installed.ok || !/\bSuccess\b/.test(installed.stdout)) {
        return `adb could not install the R1 app: ${adbSaid(installed)}`;
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    // The panel is made home only on an R1 with no home of its own, so it never starts to "Device is starting…";
    // it never takes home from another app, such as the R1 Apps launcher (#200040208).
    const holders = await on(["shell", "cmd", "role", "get-role-holders", HOME_ROLE]);
    if (!holders.ok) return `The R1 app was installed but the R1 did not say which app is its home: ${adbSaid(holders)}`;
    if (holders.stdout.trim() !== "") return null;
    const home = await on(["shell", "cmd", "role", "add-role-holder", HOME_ROLE, R1_APP, "0"]);
    if (!home.ok) return `The R1 app was installed but could not be made the home app: ${adbSaid(home)}`;
    return null;
  };
}

// The published app, fetched fresh for each install: it is small, and a new release then reaches the next R1.
export async function downloadR1App(): Promise<Uint8Array> {
  const response = await fetch(R1_APP_DOWNLOAD, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}
