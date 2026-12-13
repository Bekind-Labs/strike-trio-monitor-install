// The everyday setup page, once a panel is paired (#200039961): one headline, then THIS MAC (PANELS, RUNNER), REMOTE (#200040228),
// PROJECTS and, folded, DEVELOPER — grouped by space along a 200-wide label column, no cards or rules.
import type { SetupStatus } from "../server.ts";
import { renderHeadline } from "./headline.ts";
import { escapeHtml, short } from "./html.ts";
import { renderPanels } from "./panels.ts";
import { renderProjects } from "./projects.ts";
import { renderRemote } from "./remote-section.ts";
import { renderDeveloper, renderRunner } from "./runner-section.ts";

// The top line (#200040117): the commit that runs now — never a waiting update's — and the branch it follows, if any.
function renderTopLine({ commit, update }: SetupStatus): string {
  const branch = update ? ` · ${escapeHtml(update.branch.toUpperCase())}` : "";
  return `<div class="top-line"><span class="label">STRIKE TRIO MONITOR · SETUP</span><span class="label running">RUNNING ${short(commit)}${branch}</span></div>`;
}

export function renderEveryday(status: SetupStatus): string {
  return `${renderTopLine(status)}
${renderHeadline(status)}
<section class="group row">
<span class="label row-label">THIS MAC</span>
<div class="columns">
${renderPanels(status)}
${renderRunner(status)}
</div>
</section>
${renderRemote(status.remote, (status.panels ?? []).map(({ serial }) => serial))}
${renderProjects(status)}
${renderDeveloper(status)}`;
}
