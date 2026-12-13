// A Dev's row on the everyday setup page: its colour, its name, and its state on the right — STOPPED (#200039961), or
// whether the last sentence got in (#200039963): HELD, REACHED, NOT TAKEN with SEND A TEST — and the line under it.
import { escapeHtml } from "./html.ts";
import type { SetupDev } from "./projects.ts";

export type DevRowState = "stopped" | "held" | "reached" | "not-taken" | null;

// A stop comes first, then a sentence the runner holds; otherwise the last sentence — nothing before the first one.
export function rowStateOf({ stopped, holding, sentence }: SetupDev): DevRowState {
  if (stopped) return "stopped";
  if (holding > 0) return "held";
  return sentence?.result ?? null;
}

const MINUTE = 60_000;
export const agoOf = (ms: number) => (ms < MINUTE ? "JUST NOW" : ms < 60 * MINUTE ? `${Math.floor(ms / MINUTE)} MIN AGO` : `${Math.floor(ms / (60 * MINUTE))} H AGO`);
export const HELD_RING = `<svg class="held-ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 9 9"/></svg>`;

export const label = (html: string, quiet = false) => `<span class="label dev-state${quiet ? " quiet" : ""}">${html}</span>`;
export const note = (html: string) => `\n<p class="note dev-note">${html}</p>`;

function sendTestForm(product: string, dev: string): string {
  return `<form method="post" action="/setup/send-test"><input type="hidden" name="product" value="${escapeHtml(product)}"><input type="hidden" name="dev" value="${escapeHtml(dev)}"><button class="text-button" type="submit">SEND A TEST</button></form>`;
}

// The state on the right of the row and the line under it.
function stateOf(dev: SetupDev, product: string): { state: string; under: string } {
  const name = escapeHtml(dev.name);
  const { holding, sentence } = dev;
  const row = rowStateOf(dev);
  if (row === "stopped") return { state: label("STOPPED"), under: holding > 0 ? note(`Holding ${holding} sentence${holding === 1 ? "" : "s"} until the stop is answered.`) : "" };
  if (row === "held") return { state: label(`${HELD_RING}<span>HELD</span>`), under: note(`The runner holds the sentence. It goes in when ${name}’s session is at its prompt.`) };
  if (sentence?.result === "reached") return { state: label(`<span class="done">REACHED</span> ${agoOf(sentence.ago)}`, true), under: "" };
  if (sentence?.result === "not-taken") {
    const line = sentence.testNotSent ? `${name} is not at its input prompt, so the test was not sent.` : `Send it again from the panel. SEND A TEST checks that ${name} takes sentences.`;
    return { state: label(`<span class="needs-you">NOT TAKEN</span>`), under: `\n<div class="dev-note send-test"><p class="note">${line}</p>${sendTestForm(product, dev.name)}</div>` };
  }
  return { state: "", under: "" };
}

export function renderDev(dev: SetupDev, place: number, product: string): string {
  const slot = `dev-${(place % 2) + 1}`;
  const { state, under } = stateOf(dev, product);
  return `<div class="dev"><span class="dot ${slot}"></span><span class="dev-name">${escapeHtml(dev.name)}</span>${state}</div>${under}`;
}
