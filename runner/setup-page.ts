// The runner's setup page, opened on the Mac at http://localhost:<port>/setup (#200039282).
// It walks through the one-time steps and says, live, what the runner sees on the cable.
// Server-rendered on purpose: it works before the phone app is built and has no state of its own.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SetupStatus } from "./server.ts";

// The phone app's tokens, inlined: colors and sizes have one home (src/design/tokens.test.ts guards this page too).
const TOKENS_CSS = readFileSync(join(import.meta.dirname, "..", "src", "design", "tokens.css"), "utf8");

export function describeSetupStatus({ adb, pairing, r1App }: SetupStatus): string {
  if (adb === "device" && r1App) return `The R1 panel app could not be installed: ${r1App} The runner tries again in a minute.`;
  switch (adb) {
    case "no-adb":
      return "adb is not installed yet — do step 1.";
    case "none":
      return "No phone detected. Plug the phone into this Mac with a USB cable.";
    case "unauthorized":
      return "Phone found, but it has not allowed this Mac yet — tap Allow on the phone (step 4).";
    case "device":
      if (pairing === "paired") return "Phone detected and paired. The monitor is open on the phone.";
      if (pairing === "sent") return "Phone detected. Unlock the phone — the monitor opens there when you do. If it doesn't, press Re-pair.";
      return "Phone detected. Opening the monitor on the phone…";
  }
}

const STEPS = [
  `<b>Install adb</b> on this Mac: run <code>brew install android-platform-tools</code> in Terminal.`,
  `<b>Turn on USB debugging</b> on the phone: Settings → About phone → Software information → tap <i>Build number</i> 7 times.
   Then Settings → Developer options → turn on <i>USB debugging</i>.`,
  `<b>Turn off Samsung Auto Blocker</b>: Settings → Security and privacy → Auto Blocker → off.
   Also turn off <i>Turn on automatically</i> — otherwise One UI turns Auto Blocker back on after 30 minutes and the cable stops working.`,
  `<b>Allow this Mac</b>: plug the phone in with a USB cable. On the phone's <i>Allow USB debugging?</i> prompt,
   tick <i>Always allow from this computer</i> and tap <i>Allow</i>.`,
];

// The status line refreshes itself from /setup/status every 2 s, matching the runner's watch.
const LIVE_STATUS = `
const line = document.getElementById("status");
setInterval(async () => {
  try {
    const s = await (await fetch("/setup/status", { cache: "no-store" })).json();
    line.textContent = s.message;
  } catch {
    line.textContent = "The runner is not answering. Is it still running?";
  }
}, 2000);`;

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const short = (commit: string) => escapeHtml(commit.slice(0, 7));

// Which commit runs, from which branch, and whether the last update went wrong (#200039314).
function renderVersion({ commit, update }: SetupStatus): string {
  if (!update) {
    return `<p>Running <code>${short(commit)}</code>. Updates are off — this runner was started by hand.
Run <code>runner/install.command</code> to start it at login and keep it on a branch.</p>`;
  }
  const failure = update.failure
    ? `<div class="alert" role="alert"><p>The update to <code>${short(update.failure.commit)}</code> (${escapeHtml(update.failure.branch)}) failed —
still running <code>${short(commit)}</code>. The next commit on the branch is tried when it arrives.</p>
<pre>${escapeHtml(update.failure.message)}</pre></div>`
    : "";
  const problem = update.problem ? `<div class="alert" role="alert"><pre>${escapeHtml(update.problem)}</pre></div>` : "";
  return `<p>Running <code>${short(commit)}</code> from <b>${escapeHtml(update.branch)}</b>.
The runner checks the branch about once a minute and restarts on its newest commit.</p>
${failure}${problem}
<form method="post" action="/setup/branch">
  <label>Follow branch <input name="branch" value="${escapeHtml(update.branch)}" required></label>
  <button type="submit">Save</button>
</form>
<p>Use <code>main</code> to run each merge right away, <code>production</code> for the stable version.</p>`;
}

export function renderSetupPage(status: SetupStatus): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Strike Trio Monitor — Setup</title>
<style>${TOKENS_CSS}
  body {
    font-family: var(--font-family); line-height: var(--line-height-body);
    background: var(--color-bg); color: var(--color-text);
    max-width: var(--page-width); margin: var(--space-xl) auto; padding: 0 var(--space-l);
  }
  #status, .alert {
    padding: var(--space-m) var(--space-l); border-radius: var(--radius-card);
    border: var(--border-width) solid var(--color-quiet); background: var(--color-surface);
  }
  #status { font-weight: var(--font-weight-strong); }
  .alert { border-color: var(--color-alert); }
  .alert pre { white-space: pre-wrap; color: var(--color-text-secondary); }
  li { margin-bottom: var(--space-m); }
  code, pre { color: var(--color-text-secondary); }
  input, button { font: inherit; padding: var(--space-xs) var(--space-s); }
</style>
</head>
<body>
<h1>Connect your phone</h1>
<p id="status" role="status" aria-live="polite">${escapeHtml(describeSetupStatus(status))}</p>
<h2>One-time steps</h2>
<ol>
${STEPS.map((step) => `  <li>${step}</li>`).join("\n")}
</ol>
<p>When the phone is detected, the runner opens the monitor on the phone by itself and pairs it.
Only that phone can see your tracks and press buttons.</p>
<form method="post" action="/setup/re-pair">
  <button type="submit">Re-pair</button> — pairs the phone again with a new key. The old key stops working.
</form>
<h2>Version</h2>
${renderVersion(status)}
<script>${LIVE_STATUS}</script>
</body>
</html>`;
}
