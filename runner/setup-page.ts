// The runner's setup page, opened on the Mac at http://localhost:<port>/setup (#200039282).
// Until a panel has used the key once on this Mac it shows the first-time step for what is on the cable (#200039964);
// then step 3 while the runner checks each Dev once (#200039758); from then on it is the everyday page (#200039961), which says in one line whether the monitor is working. Either
// way the page follows the cable, live.
// Server-rendered on purpose: it works before the phone app is built and has no state of its own.
// For the same reason the build draws it once from demo data for a Dev's preview and acceptance (#200040115,
// scripts/write-setup-demo.ts): that page follows nothing and its forms send nothing.
// Each section lives in its own file under setup/, so a story changes only its own section.
import type { SetupStatus } from "./server.ts";
import { renderEveryday } from "./setup/everyday.ts";
import { PIN_BOXES } from "./setup/pin-boxes.ts";
import { LIVE_STATUS } from "./setup/status-line.ts";
import { renderSteps } from "./setup/steps.ts";
import { STYLE } from "./setup/style.ts";

export { describeSetupStatus } from "./setup/status-line.ts";

// demo: drawn once at build time from demo data for a Dev's preview and acceptance (#200040115) — marked as a demo,
// with no poll of /setup/status and forms that send nothing, since no runner is behind it.
export type SetupPageOptions = { demo?: boolean };

// A demo page stays as it is when a button is pressed. The PIN boxes work on both, so the preview shows them as they work.
const SEND_NOTHING = `document.addEventListener("submit", (event) => event.preventDefault());`;
const DEMO_MARK = `<span class="demo-mark">DEMO DATA</span>\n`;

export function renderSetupPage(status: SetupStatus, { demo = false }: SetupPageOptions = {}): string {
  // The first-time check (#200039758) shows until it is over, though the panel is paired by then.
  const everyday = !status.check && (status.onboarded === true || status.pairing === "paired");
  // The PIN boxes are drawn only under REMOTE once it is on (setup/remote-section.ts), so only that page carries their script.
  const pinBoxes = everyday && status.remote?.state === "on";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Strike Trio Monitor — Setup</title>
${STYLE}
</head>
<body class="setup ${everyday ? "everyday" : "first-time"}">
${demo ? DEMO_MARK : ""}${everyday ? renderEveryday(status) : renderSteps(status)}
<script>${demo ? SEND_NOTHING : LIVE_STATUS}${pinBoxes ? `\n${PIN_BOXES}` : ""}</script>
</body>
</html>`;
}
