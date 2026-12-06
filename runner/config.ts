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

export type RunnerConfig = { port: number; branch: string };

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
  const { port, branch } = readSaved(dir);
  const validPort = Number.isInteger(port) && (port as number) > 0 && (port as number) < 65536;
  return {
    port: validPort ? (port as number) : DEFAULT_PORT,
    branch: isBranchName(branch) ? branch : DEFAULT_BRANCH,
  };
}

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
// (#200039762), "sorbet" or "mint"; a project without one shows Sorbet. The per-Dev colors of #200039541 are ignored.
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

// A broken entry is skipped, not fatal: the other projects' cards still show.
export function loadProjects(dir: string): Project[] {
  const { projects } = readSaved(dir);
  if (!Array.isArray(projects)) return [];
  return projects.map(asProject).filter((project): project is Project => project !== null);
}

// Adds a project the installer read from its folder (#200039754). A project already registered for the same
// folder — by hand or by an earlier install — is left exactly as it is, and so are the other entries and settings.
export function addProject(dir: string, project: Project): { result: "added" | "already"; product: string } {
  const saved = readSaved(dir);
  const projects = Array.isArray(saved.projects) ? saved.projects : [];
  const existing = projects.find((entry) => (entry as { repo?: unknown } | null)?.repo === project.repo) as { product?: unknown } | undefined;
  if (existing) return { result: "already", product: isText(existing.product) ? existing.product : project.product };
  writeFileSync(join(dir, "config.json"), JSON.stringify({ ...saved, projects: [...projects, project] }, null, 2) + "\n");
  return { result: "added", product: project.product };
}
