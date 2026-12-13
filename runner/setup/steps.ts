// The first-time steps, shown until a panel has used the key once on this Mac (#200039964): only the step for what
// the runner sees on the cable right now, with no device picker — the rail Project → Panel → Check, then one step. Before
// USB debugging a phone looks the same as nothing plugged in, so the phone's help stays folded rather than chosen.
// The page reloads when what it drew from changes (status-line.ts), so it is drawn on the server only.
// After the first pairing, step 3, Check, follows the runner's first-time check (check-step.ts, #200039758).
import type { LockedPanel, PanelOnCable, SetupStatus } from "../server.ts";
import { renderCheckStep } from "./check-step.ts";
import { escapeHtml, short } from "./html.ts";
import { panelName } from "./panels.ts";
import { cannotTellSentence, outOfDateSentence } from "./project-files.ts";
import { renderFunnelAlert } from "./remote-section.ts";
import { renderDeveloper, renderRunnerState } from "./runner-section.ts";
import { stepsOf } from "./status-line.ts";
import { statusRow, stepRow } from "./step-parts.ts";

// One line under ON THE PANEL: done (ticked), to do (its letter), or what went wrong (!).
type Item = { kind: "done" | "do" | "alert"; html: string };
type Step = { title: string; line: string; needsYou?: boolean; panel: string; reason?: string; status: string; pairAgain?: boolean };

const TICK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;
const ALERT = `<svg class="mark-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 7.5v5"/><path d="M12 16.2v.1"/></svg>`;

function renderItems(items: Item[]): string {
  const mark = ({ kind }: Item, place: number) => (kind === "done" ? TICK : kind === "alert" ? "!" : String.fromCharCode(97 + place));
  return `<ol class="checklist">
${items.map((item, place) => `  <li class="item-${item.kind}"><span class="tick">${mark(item, place)}</span><span class="item-text">${item.html}</span></li>`).join("\n")}
</ol>`;
}

const PHONE_HELP = `<details class="help">
<summary><span class="label act">PLUGGED IN AND NOTHING CHANGES? TURN ON USB DEBUGGING</span></summary>
<p class="note">An Android phone shows nothing to this Mac until USB debugging is on. The R1 needs none of this.</p>
<ol class="checklist">
  <li class="item-later"><span class="tick">a</span><span class="item-text"><b>Turn on USB debugging.</b> Settings → About phone → Software information → tap <i>Build number</i> 7 times. Then Developer options → <i>USB debugging</i> on.</span></li>
  <li class="item-later"><span class="tick">b</span><span class="item-text"><b>On a Galaxy, turn off Auto Blocker</b>, and its <i>Turn on automatically</i> — otherwise it comes back after 30 minutes.</span></li>
</ol>
</details>`;

const ready = ({ panels = [] }: SetupStatus) => panels.filter(({ adb }) => adb === "device");
const who = ({ r1 }: Pick<PanelOnCable, "r1">) => (r1 ? "R1" : "phone");
const onTheCable = (panel: PanelOnCable): Item => ({ kind: "done", html: `On the cable — <b>${panelName(panel)}</b>.` });
const ALLOWED: Item = { kind: "done", html: "Allowed this Mac." };
const OUT_OF_SPACE = /INSTALL_FAILED_INSUFFICIENT_STORAGE/;

function installFailed(r1App: string, panel: PanelOnCable): Step {
  const full = OUT_OF_SPACE.test(r1App);
  return {
    needsYou: true,
    title: "The panel app did not install",
    line: full ? "The R1 is out of space, so the runner could not put the monitor on it." : "The runner could not put the monitor on the R1.",
    panel: renderItems([
      onTheCable(panel),
      ALLOWED,
      { kind: "alert", html: full ? "Free some space on the R1. The runner tries again every minute, so the app installs within a minute." : "The runner tries again every minute." },
    ]),
    reason: r1App,
    status: "Trying again every minute…",
  };
}

function unlock(panel: PanelOnCable, { app }: LockedPanel, sent: boolean): Step {
  const it = who(panel);
  return {
    title: `Unlock the ${it}`,
    line: sent ? `The runner sent the key, but the monitor has not opened: the ${it} is locked.` : `The ${it} is locked, so the runner sends the key once it is unlocked.`,
    panel: renderItems([
      onTheCable(panel),
      ALLOWED,
      ...(panel.r1 && app ? [{ kind: "done" as const, html: "Panel app installed." }] : []),
      { kind: "do", html: `Wake the ${it} and unlock it. The monitor opens by itself.` },
    ]),
    status: sent ? "Key sent · waiting for the monitor to open…" : `Waiting for the ${it} to be unlocked…`,
  };
}

function opening(panel: PanelOnCable, sent: boolean): Step {
  const it = who(panel);
  return {
    title: "Opening the monitor",
    line: sent ? `The runner sent the key to the ${it}.` : `The runner is sending the key to the ${it}.`,
    panel: renderItems([onTheCable(panel), ALLOWED, { kind: "do", html: `The monitor opens on the ${it} by itself.` }]),
    status: "Waiting for the monitor to open…",
    pairAgain: sent,
  };
}

// The one step for what the runner sees now: a failed install first, as the status line says it (status-line.ts).
function stepOf(status: SetupStatus): Step {
  const { adb, r1App, pairing, locked = [] } = status;
  // A status read before the watch listed panels (#200039962) still has the device: it is then named "Android phone".
  const listed = ready(status);
  const panels = listed.length > 0 ? listed : [{ serial: "", adb: "device" as const, r1: false, model: null }];
  if (adb === "device") {
    if (r1App) return installFailed(r1App, panels.find(({ r1 }) => r1) ?? panels[0]);
    const lock = locked.find(({ serial }) => panels.some((panel) => panel.serial === serial));
    const sent = pairing === "sent";
    if (lock) return unlock(panels.find(({ serial }) => serial === lock.serial)!, lock, sent);
    return opening(panels[0], sent);
  }
  if (adb === "no-adb") {
    return {
      title: "Install adb",
      line: "adb is not installed yet.",
      panel: renderItems([{ kind: "do", html: `<b>Install adb</b> on this Mac: run <code>brew install android-platform-tools</code> in Terminal.` }]),
      status: "Looking for adb…",
    };
  }
  if (adb === "unauthorized") {
    return {
      title: "Tap Allow on the panel",
      line: "It is on the cable, but has not allowed this Mac yet.",
      panel: renderItems([
        { kind: "done", html: "Something is on the cable." },
        { kind: "do", html: "On the panel, tick <b>Always allow from this computer</b> and tap <b>Allow</b>." },
      ]),
      status: "Waiting for Allow…",
    };
  }
  return {
    title: "Plug in your panel",
    line: "Nothing is on the cable yet.",
    panel: `<div class="plug-in">
<p class="do-text">Plug the R1 or the phone into this Mac with a USB-C cable.</p>
${PHONE_HELP}
</div>`,
    status: "Nothing on the cable yet…",
  };
}

// The panel the rail names once paired: "RABBIT R1", or "ANDROID PHONE" and its model.
const railName = ({ r1, model }: PanelOnCable) => escapeHtml(r1 ? "RABBIT R1" : `ANDROID PHONE${model ? ` ${model}` : ""}`);

// Project → Panel → Check. Project is done once a project is registered, with each project and its Devs under it;
// Panel is done once paired, with the panel on the cable under it, and Check is then the current step.
function renderRail(status: SetupStatus): string {
  const { projects = [] } = status;
  const registered = projects.length > 0;
  const named = projects.map(({ product, devs }) => `${escapeHtml(product)} · ${devs.map(({ name }) => escapeHtml(name.toUpperCase())).join(", ")}`).join(" / ");
  const project = registered
    ? `<li class="rail-step done"><span class="rail-head"><span class="rail-mark">${TICK}</span><span class="rail-line"></span></span><span class="rail-name">Project</span><span class="label">${named}</span></li>`
    : `<li class="rail-step"><span class="rail-head"><span class="rail-mark">1</span><span class="rail-line"></span></span><span class="rail-name">Project</span><span class="label">Say “모니터 연결” in a PM session</span></li>`;
  const checking = status.check !== undefined;
  const panel = ready(status)[0];
  const current = ` current" aria-current="step`;
  const panelStep = checking
    ? `<li class="rail-step done"><span class="rail-head"><span class="rail-mark">${TICK}</span><span class="rail-line"></span></span><span class="rail-name">Panel</span>${panel ? `<span class="label">${railName(panel)}</span>` : ""}</li>`
    : `<li class="rail-step${current}"><span class="rail-head"><span class="rail-mark">2</span><span class="rail-line"></span></span><span class="rail-name">Panel</span></li>`;
  return `<ol class="rail" aria-label="Setup steps">
${project}
${panelStep}
<li class="rail-step${checking ? current : ""}"><span class="rail-head"><span class="rail-mark">3</span></span><span class="rail-name">Check</span></li>
</ol>`;
}

function renderStep(step: Step): string {
  const mark = step.needsYou ? `<span class="label needs-you">${ALERT}NEEDS YOU</span>` : `<span class="label">STEP 2 OF 3</span>`;
  const reason = step.reason === undefined ? "" : `\n${stepRow("REASON", `<code class="reason">${escapeHtml(step.reason)}</code>`)}`;
  const pairAgain = step.pairAgain
    ? `\n<form method="post" action="/setup/re-pair">
  <button type="submit" class="text-button">PAIR AGAIN</button>
  <p class="aside">If it does not open, the runner sends a new key.</p>
</form>`
    : "";
  return `<section class="step">
<header class="step-head">
${mark}
<h1>${step.title}</h1>
<p>${step.line}</p>
</header>
<div class="step-rows">
${stepRow("ON THE PANEL", step.panel + pairAgain)}${reason}
${statusRow(step.status)}
</div>
</section>`;
}

// What else the runner knows that matters now, in its own words: projects whose monitor files are out of date or
// unknown (#200039761), and an update that waits or went wrong (#200039314, #200039760). Nothing when all is well.
function renderNotes(status: SetupStatus): string {
  const { projectFiles = [], update } = status;
  const named = (kind: string) => projectFiles.filter((p) => p.status === kind).map((p) => escapeHtml(p.product));
  const unknown = named("unknown");
  const files = [...named("out-of-date").map(outOfDateSentence), ...(unknown.length ? [cannotTellSentence(unknown)] : [])];
  const projects = files.length ? stepRow("PROJECTS", files.map((sentence) => `<p class="note">${sentence}</p>`).join("\n")) : "";
  const held = update?.held ? `\n<p class="note">Runner <code>${short(update.held)}</code> installs when no Dev is stopped.</p>` : "";
  const unwell = !update || update.held || update.failure || update.problem;
  const runner = unwell ? stepRow("RUNNER", renderRunnerState(status) + held) : "";
  const notes = [projects, runner].filter(Boolean);
  return notes.length ? `<div class="group step-rows">\n${notes.join("\n")}\n</div>\n` : "";
}

export function renderSteps(status: SetupStatus): string {
  return `<div class="topbar" data-steps="${escapeHtml(stepsOf(status))}"><span class="label">STRIKE TRIO MONITOR · SETUP</span><span class="label">RUNNER ${short(status.commit)}</span></div>
${renderRail(status)}
${status.check ? renderCheckStep(status.check, status) : renderStep(stepOf(status))}
${renderNotes(status)}${renderFunnelAlert(status.remote)}${renderDeveloper(status)}`;
}
