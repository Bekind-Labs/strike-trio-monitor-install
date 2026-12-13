// Whether a registered project's monitor files are as new as this runner needs (#200039761). A project picks up
// newer files only by running 「모니터 연결」 again, and a project with older ones silently misses Dev stops
// (#200039750) — so the panel says so.
//
// The project's version: CLAUDE.md line 2 `<!-- strike-trio-version: X.Y.Z … -->` first, else strike-trio.json
// `skillVersion` — an upgrade that changes only PM documents leaves strike-trio.json behind. The minimum is the one
// the monitor declares next to the project files in its install package (MIN_SKILL_VERSION, #200039757). The package
// manifest's monitor commit is not copied into a project, so it cannot be read here.
// Read on every poll: once the files are updated, the next read says so.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MIN_SKILL_VERSION } from "../commands/lib/project-files.mjs";
import type { Project } from "./config.ts";

export type FilesStatus = "current" | "out-of-date" | "unknown";
export type ProjectFilesStatus = { product: string; status: FilesStatus };

const VERSION = /^\d+\.\d+\.\d+$/;
const VERSION_LINE = /^<!--\s*strike-trio-version:\s*(\d+\.\d+\.\d+)\b/;

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

function fromClaudeMd(repo: string): string | null {
  const line = (readText(join(repo, "CLAUDE.md")) ?? "").split(/\r?\n/)[1] ?? "";
  return VERSION_LINE.exec(line.trim())?.[1] ?? null;
}

function fromStrikeTrioJson(repo: string): string | null {
  try {
    const { skillVersion } = JSON.parse(readText(join(repo, "strike-trio.json")) ?? "") as { skillVersion?: unknown };
    return typeof skillVersion === "string" && VERSION.test(skillVersion) ? skillVersion : null;
  } catch {
    return null;
  }
}

// The Strike Trio version the project was set up or last upgraded with; null for a 1.x project that records none.
export function projectSkillVersion(repo: string): string | null {
  return fromClaudeMd(repo) ?? fromStrikeTrioJson(repo);
}

const partsOf = (version: string) => version.split(".").map(Number);

function isOlder(version: string, minimum: string): boolean {
  const [a, b] = [partsOf(version), partsOf(minimum)];
  const differs = a.findIndex((part, i) => part !== b[i]);
  return differs !== -1 && a[differs] < b[differs];
}

export function filesStatusOf(repo: string, minimum: string): FilesStatus {
  const version = projectSkillVersion(repo);
  if (version === null) return "unknown";
  return isOlder(version, minimum) ? "out-of-date" : "current";
}

export function readFilesStatuses(projects: Project[], minimum: string = MIN_SKILL_VERSION): ProjectFilesStatus[] {
  return projects.map(({ product, repo }) => ({ product, status: filesStatusOf(repo, minimum) }));
}

// The products whose header shows OUT OF DATE. A project that records no version is left to the setup page.
export function filesOutOfDate(projects: Project[], minimum: string = MIN_SKILL_VERSION): string[] {
  return readFilesStatuses(projects, minimum)
    .filter(({ status }) => status === "out-of-date")
    .map(({ product }) => product);
}
