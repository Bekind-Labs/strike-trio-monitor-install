// The status line /setup/status answers with — what the runner sees on the cable right now — and the script that keeps
// the setup page following it.
import type { SetupStatus } from "../server.ts";

export function describeSetupStatus({ adb, pairing, r1App }: SetupStatus): string {
  if (adb === "device" && r1App) return `The R1 panel app could not be installed: ${r1App} The runner tries again in a minute.`;
  switch (adb) {
    case "no-adb":
      return "adb is not installed yet — run brew install android-platform-tools in Terminal.";
    case "none":
      return "No phone detected. Plug the phone into this Mac with a USB cable.";
    case "unauthorized":
      return "Phone found, but it has not allowed this Mac yet — tap Allow on the phone.";
    case "device":
      if (pairing === "paired") return "Phone detected and paired. The monitor is open on the phone.";
      if (pairing === "sent") return "Phone detected. Unlock the phone — the monitor opens there when you do. If it doesn't, press Re-pair.";
      return "Phone detected. Opening the monitor on the phone…";
  }
}

// Everything the everyday page draws from the cable (#200039962): the panels, the pairing, adb and the R1 app. The page
// carries it, and the browser works it out again from each /setup/status answer, so both must stay one function: it is
// written into the page's script as it is.
export const cableOf = (status: Pick<SetupStatus, "panels" | "pairing" | "adb" | "r1App">) =>
  JSON.stringify([status.panels ?? [], status.pairing, status.adb, status.r1App]);

// Everything the first-time steps draw from (#200039964): the cable as above, which panel is locked, whether
// onboarding is done, and the first-time check (#200039758) — so the step follows the cable and each Dev's check, and
// the everyday page opens by itself once it is over.
// Kept apart from cableOf: a panel locking or unlocking must not reload the everyday page.
export const stepsOf = (status: Pick<SetupStatus, "panels" | "pairing" | "adb" | "r1App" | "locked" | "onboarded" | "check">) =>
  JSON.stringify([status.panels ?? [], status.pairing, status.adb, status.r1App, status.locked ?? [], status.onboarded ?? false, status.check ?? null]);

// Every 2 s, matching the runner's watch: each page reloads when what it drew changed. The everyday page follows the
// cable (a panel unplugged, plugged in or allowed; the pairing lost), so its list and its headline follow together; the
// first-time steps follow the cable, the lock and the first pairing. The status line says only when the runner is gone.
export const LIVE_STATUS = `
const line = document.getElementById("status");
const drawn = document.querySelector("[data-cable]");
const steps = document.querySelector("[data-steps]");
const cableOf = ${cableOf.toString()};
const stepsOf = ${stepsOf.toString()};
setInterval(async () => {
  try {
    const s = await (await fetch("/setup/status", { cache: "no-store" })).json();
    if (drawn && cableOf(s) !== drawn.dataset.cable) location.reload();
    if (steps && stepsOf(s) !== steps.dataset.steps) location.reload();
  } catch {
    if (line) line.textContent = "The runner is not answering. Is it still running?";
  }
}, 2000);`;
