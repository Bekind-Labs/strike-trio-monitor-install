// The theme picker under each project on the everyday setup page (#200039759, #200040084): the four themes in four
// equal columns, each as its two colours and its name. The project's own is CHOSEN (SHARED WITH the other project that
// has it, from a fifth project on) inside a Mint ring; a theme another project uses is TAKEN BY it, unfilled and out of
// reach; a free one is one filled button, its swatches, name and PICK, that posts /setup/theme.
import { THEMES, type Theme } from "../../src/monitor/dev-colors.ts";
import { escapeHtml, listOf } from "./html.ts";

type Themed = { product: string; theme: Theme };

const swatches = `<span class="swatches"><span class="swatch dev-1"></span><span class="swatch dev-2"></span></span>`;
const named = (theme: Theme, label: string) => `${swatches}<span class="theme-name">${theme.toUpperCase()}</span>${label}`;
const label = (role: string, words: string) => `<span class="label${role ? ` ${role}` : ""}">${words}</span>`;

function renderOption(theme: Theme, project: Themed, all: Themed[]): string {
  const others = all.filter((other) => other !== project && other.theme === theme).map((other) => other.product);
  const whose = escapeHtml(listOf(others));
  if (theme === project.theme)
    return `<span class="theme-option chosen" data-theme="${theme}" aria-current="true">${named(theme, label("done", others.length > 0 ? `SHARED WITH ${whose}` : "✓ CHOSEN"))}</span>`;
  if (others.length > 0) return `<span class="theme-option taken" data-theme="${theme}" aria-disabled="true">${named(theme, label("", `TAKEN BY ${whose}`))}</span>`;
  return `<button type="submit" name="theme" value="${theme}" class="theme-option free" data-theme="${theme}">${named(theme, label("act", "PICK"))}</button>`;
}

export function renderThemePicker(project: Themed, all: Themed[]): string {
  return `<form class="theme-picker" method="post" action="/setup/theme">
<input type="hidden" name="product" value="${escapeHtml(project.product)}">
<span class="label">THEME</span>
<div class="theme-options">
${THEMES.map((theme) => renderOption(theme, project, all)).join("\n")}
</div>
</form>`;
}
