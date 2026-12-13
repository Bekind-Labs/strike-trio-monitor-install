// Step 3, Check, of the first-time steps (#200039758): the canvas's SetupCheck and SetupCheckDone boards. The runner
// checks each Dev once by itself (first-check.ts); this draws each Dev's row as it goes — SENDING, then REACHED or
// HELD — and, once a test is held, OPEN THE EVERYDAY PAGE as the only filled button, so the page never traps the PM.
import type { SetupCheck, SetupCheckDev } from "../first-check.ts";
import type { SetupStatus } from "../server.ts";
import { agoOf, HELD_RING, label, note } from "./dev-row.ts";
import { escapeHtml, listOf } from "./html.ts";
import { statusRow, stepRow } from "./step-parts.ts";

function stateOf({ dev, state, ago = 0, say = "", test }: SetupCheckDev): { state: string; under: string } {
  const name = escapeHtml(dev);
  if (state === "sending") return { state: label(`${HELD_RING}<span>SENDING</span>`), under: "" };
  if (state === "reached") return { state: label(`<span class="done">REACHED</span> ${agoOf(ago)}`, true), under: "" };
  const why = test
    ? `${name}’s session is closed or busy. The runner holds the test, and it goes in when the session opens.`
    : `The runner holds “${escapeHtml(say)}”. It goes in when ${name}’s session is at its prompt.`;
  return { state: label(`${HELD_RING}<span>HELD</span>`), under: note(why) };
}

function renderDev(dev: SetupCheckDev, place: number): string {
  const { state, under } = stateOf(dev);
  return `<div class="dev"><span class="dot dev-${(place % 2) + 1}"></span><span class="dev-name">${escapeHtml(dev.dev)}</span>${state}</div>${under}`;
}

// One row per project, its Devs in its own colours.
function renderProjects(check: SetupCheck, { projects = [] }: SetupStatus): string[] {
  const products = [...new Set(check.devs.map(({ product }) => product))];
  return products.map((product) => {
    const theme = projects.find((p) => p.product === product)?.theme;
    const devs = check.devs.filter((d) => d.product === product);
    return stepRow(escapeHtml(product), devs.map(renderDev).join("\n"), theme ? ` data-theme="${theme}"` : "");
  });
}

// "lumi", or "FBK’s lumi" once more than one project is checked.
function namesOf(devs: SetupCheckDev[], all: SetupCheckDev[]): string[] {
  const several = new Set(all.map(({ product }) => product)).size > 1;
  return devs.map(({ product, dev }) => escapeHtml(several ? `${product}’s ${dev}` : dev));
}

function headOf(check: SetupCheck): { title: string; line: string } {
  const held = check.devs.filter(({ state }) => state === "held");
  if (!check.finished || held.length === 0) {
    const line = check.devs.length === 0 ? "Paired. No Dev is registered yet: say “모니터 연결” in a PM session." : "Paired. The runner sends one test sentence to each Dev, once.";
    return { title: "Checking each Dev", line };
  }
  const heldNames = namesOf(held, check.devs);
  const reached = namesOf(check.devs.filter(({ state }) => state === "reached"), check.devs);
  const got = reached.length ? `${listOf(reached)} got it. ` : "";
  if (held.length === 1) return { title: `${heldNames[0]}’s test is held`, line: `${got}${heldNames[0]}’s will go in when its session opens.` };
  return { title: `${listOf(heldNames)}’s tests are held`, line: `${got}Their tests go in when their sessions open.` };
}

export function renderCheckStep(check: SetupCheck, status: SetupStatus): string {
  const { title, line } = headOf(check);
  const done = check.finished && check.devs.some(({ state }) => state === "held");
  const button = done
    ? `\n<form method="post" action="/setup/everyday">
  <button type="submit" class="pill">OPEN THE EVERYDAY PAGE</button>
</form>`
    : "";
  const heldNames = namesOf(check.devs.filter(({ state }) => state === "held"), check.devs);
  const tail = done
    ? stepRow("NEXT", `<p class="note">When every Dev is reached, this step closes by itself and the everyday page opens. A held test does not keep you here: the everyday page shows ${listOf(heldNames)}’s line${heldNames.length === 1 ? "" : "s"} until it goes in.</p>`)
    : statusRow(check.sendingTo ? `Sending the test to ${escapeHtml(check.sendingTo)}…` : "Waiting for a Dev to check…");
  return `<section class="step">
<header class="step-head">
<span class="label">STEP 3 OF 3</span>
<h1>${title}</h1>
<p>${line}</p>${button}
</header>
<div class="step-rows">
${[...renderProjects(check, status), tail].join("\n")}
</div>
</section>`;
}
