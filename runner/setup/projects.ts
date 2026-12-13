// PROJECTS on the everyday setup page (#200039961): the theme line said once (#200040084), then each registered project
// in its theme with its Devs and the theme picker (#200039759).
import { basename } from "node:path";
import type { Project } from "../config.ts";
import type { LastSentence } from "../dev-sentences.ts";
import type { SetupStatus } from "../server.ts";
import { renderDev } from "./dev-row.ts";
import { escapeHtml } from "./html.ts";
import { renderNotOnPanel } from "./not-on-panel.ts";
import { renderThemePicker } from "./theme-picker.ts";
import { themeOf, type Theme } from "../../src/monitor/dev-colors.ts";

// Whether the last sentence typed into the Dev's session got in (#200039963, dev-sentences.ts): reached, ago ms ago, or
// not taken — testNotSent when SEND A TEST then found the Dev away from its prompt.
export type DevSentence = { result: "reached"; ago: number } | { result: "not-taken"; testNotSent?: true };
// stopped: the session-state hook says the Dev waits on the PM. holding: sentences the runner keeps until it can type them.
// sentence: absent until the runner sent the Dev one since it started.
export type SetupDev = { name: string; stopped: boolean; holding: number; sentence?: DevSentence };
export type SetupProject = { product: string; folder: string; theme: Theme; devs: SetupDev[] };
type Whose = { product: string; dev: string };

const of = (product: string, dev: string) => (whose: Whose) => whose.product === product && whose.dev === dev;

function sentenceOf(last: LastSentence | undefined, now: number): { sentence?: DevSentence } {
  if (!last) return {};
  if (last.result === "reached") return { sentence: { result: "reached", ago: now - last.at } };
  return { sentence: { result: "not-taken", ...(last.testNotSent ? { testNotSent: true as const } : {}) } };
}

export function setupProjectsOf(projects: Project[], stops: Whose[], held: Whose[], last: LastSentence[] = [], now = 0): SetupProject[] {
  return projects.map(({ product, repo, devs, theme }) => ({
    product,
    folder: basename(repo),
    theme: themeOf(theme),
    devs: devs.map((name) => ({
      name,
      stopped: stops.some(of(product, name)),
      holding: held.filter(of(product, name)).length,
      ...sentenceOf(last.find(of(product, name)), now),
    })),
  }));
}

// Where a project's row sits on the page: the runner sends the page back there after a theme pick (#200040084).
export const projectAnchor = (product: string) => `project-${encodeURIComponent(product)}`;

function renderProject(project: SetupProject, all: SetupProject[], outOfDate: boolean): string {
  const { product, folder, theme, devs } = project;
  const chip = outOfDate ? `<div class="project-chip"><span class="chip">OUT OF DATE</span></div>\n` : "";
  return `<section class="project row" id="${escapeHtml(projectAnchor(product))}" data-theme="${theme}">
<div class="row-label project-name">
<span class="product">${escapeHtml(product)}</span>
<code class="folder">${escapeHtml(folder)}</code>
</div>
<div class="devs">
${chip}${devs.map((dev, place) => renderDev(dev, place, product)).join("\n")}
${renderThemePicker(project, all)}
<form class="take-off" method="post" action="/setup/project-off">
<input type="hidden" name="product" value="${escapeHtml(product)}">
<button type="submit" class="text-button">TAKE OFF</button>
</form>
</div>
</section>`;
}

export function renderProjects({ projects = [], projectFiles = [], notOnPanel = [] }: SetupStatus): string {
  const outOfDate = (product: string) => projectFiles.some((p) => p.product === product && p.status === "out-of-date");
  return `<section class="group projects">
<span class="label">PROJECTS</span>
<p class="note">Each project has its own theme. Pick any one no other project uses, any time.</p>
${projects.map((project) => renderProject(project, projects, outOfDate(project.product))).join("\n")}
${renderNotOnPanel(notOnPanel)}
<p class="note add-project">To add a project, say “모니터 연결” in its PM session. It appears here.</p>
</section>`;
}
