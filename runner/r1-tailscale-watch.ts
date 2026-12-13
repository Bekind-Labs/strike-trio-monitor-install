// What the adb watch keeps about Tailscale on each R1 (#200040226, #200040227), kept across unplugging:
//   - setUp (r1-tailscale.ts) installs and sets Tailscale up over the cable once per start-up of the R1 when it worked,
//     again after ten minutes when it did not (the download is ~108 MB);
//   - once it worked, r1SignIn (r1-sign-in.ts) reads the R1's tailnet every ten seconds, and signIn — the setup page's
//     button — signs the R1 in from the Mac;
//   - lineOf gives what the R1's line on the setup page says: why the setup or the last sign-in did not work, and its tailnet.
import type { RunAdb } from "./adb-watch.ts";
import type { R1SignIn, R1Tailnet } from "./r1-sign-in.ts";
import type { SetUpTailscale } from "./r1-tailscale.ts";
import type { PanelOnCable } from "./server.ts";

// A Tailscale setup that did not work (a download that did not match the pin, another build on the R1) waits longer.
const TAILSCALE_RETRY_MS = 600_000;
// The R1's tailnet is read this often, so the setup page follows a sign-in finished in the Mac's browser.
const TAILNET_READ_MS = 10_000;

export type R1TailscaleWatch = {
  // boot: which start-up of the R1 this is.
  tick(serial: string, on: RunAdb, boot: string): Promise<void>;
  signIn(serial: string, on: RunAdb): Promise<void>;
  lineOf(serial: string): Pick<PanelOnCable, "tailscale" | "tailnet" | "signIn">;
};

export function createR1TailscaleWatch({ setUp, r1SignIn, now }: { setUp: SetUpTailscale; r1SignIn?: R1SignIn; now: () => number }): R1TailscaleWatch {
  // The start-up of each R1 Tailscale was last set up on, and why it did not work then (null: it did).
  const setUpOn = new Map<string, { boot: string; at: number; why: string | null }>();
  // Each R1's tailnet as last read, and why its last sign-in did not work; the R1s signing in now.
  const tailnetOf = new Map<string, { at: number; tailnet: R1Tailnet | null }>();
  const signInWhy = new Map<string, string>();
  const signingIn = new Set<string>();

  async function setUpOnce(serial: string, on: RunAdb, boot: string) {
    const last = setUpOn.get(serial);
    if (last?.boot === boot && (last.why === null || now() - last.at < TAILSCALE_RETRY_MS)) return;
    setUpOn.set(serial, { boot, at: now(), why: await setUp(on) });
  }

  async function readTailnet(serial: string, on: RunAdb) {
    if (!r1SignIn || setUpOn.get(serial)?.why !== null) return;
    const last = tailnetOf.get(serial);
    if (last && now() - last.at < TAILNET_READ_MS) return;
    tailnetOf.set(serial, { at: now(), tailnet: await r1SignIn.read(on) });
  }

  return {
    async tick(serial, on, boot) {
      await setUpOnce(serial, on, boot);
      await readTailnet(serial, on);
    },
    async signIn(serial, on) {
      if (!r1SignIn || signingIn.has(serial)) return;
      signingIn.add(serial);
      try {
        const why = await r1SignIn.signIn(on, tailnetOf.get(serial)?.tailnet ?? null);
        if (why === null) signInWhy.delete(serial);
        else signInWhy.set(serial, why);
      } finally {
        signingIn.delete(serial);
        // Read again on the next tick: the sign-in may be finished in the Mac's browser any moment now.
        tailnetOf.delete(serial);
      }
    },
    lineOf(serial) {
      const tailscale = setUpOn.get(serial)?.why;
      const tailnet = tailnetOf.get(serial)?.tailnet;
      const signIn = signInWhy.get(serial);
      return { ...(tailscale ? { tailscale } : {}), ...(tailnet ? { tailnet } : {}), ...(signIn ? { signIn } : {}) };
    },
  };
}
