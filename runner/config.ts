// The runner's settings file: <config dir>/config.json (#200039282). Editable by hand or, for the branch,
// on the Mac setup page (#200039314). A broken or missing file never stops the runner — it falls back to
// the defaults.
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { THEMES, type Theme } from "../src/monitor/dev-colors.ts";

// Where the runner keeps config.json; STRIKE_TRIO_MONITOR_CONFIG_DIR lets a Dev try a second runner.
export function configDirOf(env: NodeJS.ProcessEnv = process.env): string {
  return env.STRIKE_TRIO_MONITOR_CONFIG_DIR ?? join(homedir(), ".config", "strike-trio-monitor");
}

export const DEFAULT_PORT = 8787;
// main while the monitor is being built (using it right after a merge is the Mac-side acceptance),
// production once stable or as the fallback when main breaks (iteration-plan 2026-12-01).
export const DEFAULT_BRANCH = "main";

// remote: the PM turned remote access on from the setup page (#200040228); it opens only when Tailscale allows it (tailscale.ts).
export type RunnerConfig = { port: number; branch: string; remote: boolean };

// The name goes to `git fetch origin <branch>`: letters, digits and . _ / - only, no leading "-" (an
// option) and no ".." (a range).
export function isBranchName(name: unknown): name is string {
  return typeof name === "string" && /^[A-Za-z0-9._/][A-Za-z0-9._/-]*$/.test(name) && !name.includes("..");
}

function readSaved(dir: string): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(readFileSync(join(dir, "config.json"), "utf8"));
    return saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as Record<string, unknown>) : {};
  } catch {
    return {}; // No config yet, or a broken one: run on the defaults rather than not at all.
  }
}

export function loadConfig(dir: string): RunnerConfig {
  const { port, branch, remote } = readSaved(dir);
  const validPort = Number.isInteger(port) && (port as number) > 0 && (port as number) < 65536;
  return {
    port: validPort ? (port as number) : DEFAULT_PORT,
    branch: isBranchName(branch) ? branch : DEFAULT_BRANCH,
    remote: remote === true,
  };
}

const saveRemote = (dir: string, remote: boolean) => writeFileSync(join(dir, "config.json"), JSON.stringify({ ...readSaved(dir), remote }, null, 2) + "\n");
export const saveRemoteOn = (dir: string) => saveRemote(dir, true);
// Turned off from the setup page (#200040230): it stays off across restarts until the PM turns it on again.
export const saveRemoteOff = (dir: string) => saveRemote(dir, false);

export function saveBranch(dir: string, branch: string): boolean {
  if (!isBranchName(branch)) return false;
  writeFileSync(join(dir, "config.json"), JSON.stringify({ ...readSaved(dir), branch }, null, 2) + "\n");
  return true;
}

// A project whose tracks the monitor shows (#200039284). Registered by install.command (#200039754) or by hand
// in config.json, outside any repo;
// previews and acceptance may be left out there and come from the repo's strike-trio.json (#200039578).
// previews: each Dev's preview address (#200039304), e.g. { "echo": "https://dev-echo--<site>.netlify.app" };
// a Dev without one stays at "Pushed". acceptance: the project's acceptance address (#200039305), e.g.
// "https://main--<site>.netlify.app"; a project without one stays at "Merged". theme: the project's two Dev colours
// (#200039762), "sorbet", "mint", "volt" or "flare" (#200040026), saved at registration and picked on the setup page; a project
// without one shows the first theme no other project uses (withThemes, #200039759). The per-Dev colors of #200039541 are ignored.
export type Project = { product: string; repo: string; devs: string[]; previews?: Record<string, string>; acceptance?: string; theme?: Theme };

const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
// A Dev name becomes part of a file path (documents/tracks/dev-<name>.md), so it may not hold a "/" or "..".
export const isDevName = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]+$/.test(value);

// The runner asks <address>/version.txt, so only a web address passes.
function isWebAddress(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return ["https:", "http:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

// A broken preview is left out, not the project: its card stays at "Pushed".
function asPreviews(value: unknown, devs: string[]): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const kept = Object.entries(value).filter(([dev, url]) => devs.includes(dev) && isWebAddress(url));
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

// A theme that is not one of THEMES is left out, not the project: it shows Sorbet.
const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);

// The project's own addresses (#200039578): strike-trio.json at the repo root, the same file the PM listener
// reads — { "devs": { "<dev>": { "preview": "…" } }, "acceptance": "…" }. A missing or broken file gives none.
function readRepoAddresses(repo: string): { previews?: Record<string, string>; acceptance?: unknown } {
  try {
    const file: unknown = JSON.parse(readFileSync(join(repo, "strike-trio.json"), "utf8"));
    if (!file || typeof file !== "object" || Array.isArray(file)) return {};
    const { devs, acceptance } = file as Record<string, unknown>;
    if (!devs || typeof devs !== "object" || Array.isArray(devs)) return { acceptance };
    const previews = Object.entries(devs).map(([dev, entry]) => [dev, (entry as { preview?: unknown } | null)?.preview]);
    return { previews: Object.fromEntries(previews), acceptance };
  } catch {
    return {};
  }
}

function asProject(value: unknown): Project | null {
  if (!value || typeof value !== "object") return null;
  const { product, repo, devs, previews, acceptance, theme } = value as Record<string, unknown>;
  if (!isText(product) || !isText(repo) || !isAbsolute(repo)) return null;
  if (!Array.isArray(devs) || devs.length === 0 || !devs.every(isDevName)) return null;
  // config.json wins over the repo file, address by address, so a hand-filled entry keeps working.
  const fromRepo = readRepoAddresses(repo);
  const kept = asPreviews({ ...asPreviews(fromRepo.previews, devs), ...asPreviews(previews, devs) }, devs);
  const keptAcceptance = isWebAddress(acceptance) ? acceptance : isWebAddress(fromRepo.acceptance) ? fromRepo.acceptance : undefined;
  // A broken address is left out, not the project: its cards stay at "Pushed" or "Merged".
  return { product, repo, devs, ...(kept ? { previews: kept } : {}), ...(keptAcceptance ? { acceptance: keptAcceptance } : {}), ...(isTheme(theme) ? { theme } : {}) };
}

// A project taken off the panel on the setup page (#200040235) keeps its entry with "off": true; an entry without it is on.
// The mark is fixed: commands/lib/panel-registered.mjs and the Strike Trio skill read the same shape.
const isOff = (entry: unknown) => (entry as { off?: unknown } | null)?.off === true;
const repoOf = (entry: unknown) => (entry as { repo?: unknown } | null)?.repo;

// A broken entry is skipped, not fatal: the other projects' cards still show.
function readProjects(dir: string, off: boolean): Project[] {
  const { projects } = readSaved(dir);
  if (!Array.isArray(projects)) return [];
  return projects.filter((entry) => isOff(entry) === off).map(asProject).filter((project): project is Project => project !== null);
}

// The projects on the panel: everything that reads projects (cards, next actions, stops, previews, Accept) skips one that is off.
export const loadProjects = (dir: string): Project[] => readProjects(dir, false);
// The projects taken off the panel, for the setup page's "Not on the panel" list.
export const loadOffProjects = (dir: string): Project[] => readProjects(dir, true);

// The theme each project shows (#200039759): its saved one, or else the first theme no project uses, in the order of
// THEMES. With every theme in use (a fifth project), the one the fewest projects use, earliest in that order on a tie.
export function withThemes(projects: Project[]): Project[] {
  const count = new Map<Theme, number>(THEMES.map((theme) => [theme, 0]));
  for (const { theme } of projects) if (theme) count.set(theme, (count.get(theme) ?? 0) + 1);
  return projects.map((project) => {
    if (project.theme) return project;
    const fewest = Math.min(...count.values());
    const theme = THEMES.find((each) => count.get(each) === fewest) as Theme;
    count.set(theme, fewest + 1);
    return { ...project, theme };
  });
}

// Writes the projects list back with every valid project's theme as it shows now, so a project that had none keeps
// the theme it was shown when another project changes; broken entries stay as they are.
function saveProjects(dir: string, saved: Record<string, unknown>, entries: unknown[], themeOfRepo: (repo: string) => Theme | undefined) {
  const projects = entries.map((entry) => {
    const repo = (entry as { repo?: unknown } | null)?.repo;
    const theme = typeof repo === "string" ? themeOfRepo(repo) : undefined;
    return theme ? { ...(entry as object), theme } : entry;
  });
  writeFileSync(join(dir, "config.json"), JSON.stringify({ ...saved, projects }, null, 2) + "\n");
}

// The PM's pick on the setup page (#200039759). A theme another project shows cannot be picked; false then, and when
// the theme or the project is unknown.
export function saveTheme(dir: string, product: string, theme: string): boolean {
  if (!isTheme(theme)) return false;
  const shown = withThemes(loadProjects(dir));
  const project = shown.find((each) => each.product === product);
  if (!project || shown.some((other) => other !== project && other.theme === theme)) return false;
  const saved = readSaved(dir);
  const picked = shown.map((each) => (each === project ? { ...each, theme } : each));
  saveProjects(dir, saved, saved.projects as unknown[], (repo) => picked.find((each) => each.repo === repo)?.theme);
  return true;
}

// Adds a project the installer read from its folder (#200039754). A project already registered for the same
// folder — by hand or by an earlier install — is left exactly as it is, and so are the other entries and settings.
export function addProject(dir: string, project: Project): { result: "added" | "already"; product: string } {
  const saved = readSaved(dir);
  const projects = Array.isArray(saved.projects) ? saved.projects : [];
  const existing = projects.find((entry) => (entry as { repo?: unknown } | null)?.repo === project.repo) as { product?: unknown } | undefined;
  if (existing) return { result: "already", product: isText(existing.product) ? existing.product : project.product };
  // Saved with the theme it is first shown in (#200039759), so it keeps it when another project changes.
  const theme = withThemes([...loadProjects(dir), project]).at(-1)?.theme;
  writeFileSync(join(dir, "config.json"), JSON.stringify({ ...saved, projects: [...projects, { ...project, ...(theme ? { theme } : {}) }] }, null, 2) + "\n");
  return { result: "added", product: project.product };
}


// TAKE OFF on the setup page (#200040235): the entry stays, marked off, with the theme it showed saved so it can come back
// in it; nothing else in it changes. false when no project on the panel has that name.
export function takeOff(dir: string, product: string): boolean {
  const shown = withThemes(loadProjects(dir));
  const project = shown.find((each) => each.product === product);
  if (!project) return false;
  const saved = readSaved(dir);
  const entries = (saved.projects as unknown[]).map((entry) => (!isOff(entry) && repoOf(entry) === project.repo ? { ...(entry as object), off: true } : entry));
  saveProjects(dir, saved, entries, (repo) => shown.find((each) => each.repo === repo)?.theme);
  return true;
}

// PUT ON for a project taken off: the off key goes and it is on again with its Devs and its theme — or, when another
// project picked that theme meanwhile, the first free one. false when no project off has that name, or one on the panel does.
export function putOn(dir: string, product: string): boolean {
  const project = loadOffProjects(dir).find((each) => each.product === product);
  const on = loadProjects(dir);
  if (!project || on.some((each) => each.product === product)) return false;
  const taken = withThemes(on).some((each) => each.theme === project.theme);
  const saved = readSaved(dir);
  const entries = (saved.projects as unknown[]).map((entry) => {
    if (!isOff(entry) || repoOf(entry) !== project.repo) return entry;
    const back = { ...(entry as Record<string, unknown>) };
    delete back.off;
    if (taken) delete back.theme;
    return back;
  });
  writeFileSync(join(dir, "config.json"), JSON.stringify({ ...saved, projects: entries }, null, 2) + "\n");
  const shown = withThemes(loadProjects(dir));
  saveProjects(dir, readSaved(dir), entries, (repo) => shown.find((each) => each.repo === repo)?.theme);
  return true;
}
