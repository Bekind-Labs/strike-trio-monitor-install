// Projects off the panel on the everyday setup page (#200040235): NOT ON THE PANEL under PROJECTS — each project taken off
// and each Strike Trio project folder the panel does not know, with PUT ON, or for an older project the sentence that says
// how to make it ready — and the one question before taking off a project with something in progress.
import type { NotOnPanel } from "../panel-projects.ts";
import { answerPage } from "./answer-page.ts";
import { escapeHtml } from "./html.ts";
import { projectAnchor } from "./projects.ts";

export const NOT_READY = "Upgrade this project to Strike Trio 2.4 to put it on the panel.";

const productField = (product: string) => `<input type="hidden" name="product" value="${escapeHtml(product)}">`;

function renderOffProject({ product, folder, canPutOn }: NotOnPanel): string {
  const action = canPutOn
    ? `<form method="post" action="/setup/project-on">\n${productField(product)}\n<button type="submit" class="text-button">PUT ON</button>\n</form>`
    : `<p class="note">${NOT_READY}</p>`;
  return `<li class="off-project">
<div class="project-name"><span class="product">${escapeHtml(product)}</span><code class="folder">${escapeHtml(folder)}</code></div>
${action}
</li>`;
}

export function renderNotOnPanel(list: NotOnPanel[]): string {
  if (list.length === 0) return "";
  return `<section class="not-on-panel row" id="not-on-panel">
<span class="label row-label">NOT ON THE PANEL</span>
<ul class="off-list">
${list.map(renderOffProject).join("\n")}
</ul>
</section>`;
}

// The answer to TAKE OFF on a project at work: what is in progress, TAKE OFF ANYWAY, and the way back to its row.
export const renderTakeOffAsk = (product: string, inProgress: string[]) =>
  answerPage(
    `Take ${escapeHtml(product)} off?`,
    "TAKE OFF",
    `<p class="note">${escapeHtml(product)} has something in progress: ${escapeHtml(inProgress.join(" · "))}.</p>
<p class="note">Taken off, its cards leave every panel. Its repo stays as it is, so PUT ON brings it back as it was.</p>
<form method="post" action="/setup/project-off">
${productField(product)}
<input type="hidden" name="confirmed" value="yes">
<button type="submit" class="text-button">TAKE OFF ANYWAY</button>
</form>`,
    `/setup#${escapeHtml(projectAnchor(product))}`,
    "projects",
  );
