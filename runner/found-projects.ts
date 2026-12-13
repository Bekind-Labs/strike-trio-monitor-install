// The "Not on the panel" list's found folders on the setup page (#200040235): Strike Trio project folders one level under
// ~/Documents/Claude/Projects/ that config.json does not name, read the way the installer reads one (readProjectFolder),
// and whether each is panel-ready. The runner only reads these folders; it registers one only from this list, never a
// folder a page sends.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { PROJECT_FILES } from "../commands/lib/project-files.mjs";
import type { Project } from "./config.ts";
import { readProjectFolder } from "./register-project.ts";

export const DEFAULT_PROJECTS_ROOT = join(homedir(), "Documents", "Claude", "Projects");

export type FoundProject = { product: string; folder: string; repo: string; devs: string[]; ready: boolean };

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

// Panel-ready: the files 「모니터 연결」 puts in (PROJECT_FILES), and each Dev's ready command launches it through
// tmux_dev_launch, so the runner can see and type into its session.
export function isPanelReady({ repo, devs }: Pick<Project, "repo" | "devs">): boolean {
  if (!PROJECT_FILES.every((file) => existsSync(join(repo, file)))) return false;
  return devs.every((dev) => readText(join(repo, "commands", `ready-${dev}.command`))?.includes("tmux_dev_launch") === true);
}

function subfolders(root: string): string[] {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => join(root, entry.name))
      .sort();
  } catch {
    return []; // No projects folder on this Mac: nothing found.
  }
}

// known: the repos config.json names, on the panel or off.
export function findProjectFolders(root: string, known: string[]): FoundProject[] {
  const knownRepos = new Set(known.map((repo) => resolve(repo)));
  return subfolders(root)
    .filter((folder) => !knownRepos.has(resolve(folder)))
    .map(readProjectFolder)
    .filter((project): project is Project => project !== null)
    .map(({ product, repo, devs }) => ({ product, folder: basename(repo), repo, devs, ready: isPanelReady({ repo, devs }) }));
}
