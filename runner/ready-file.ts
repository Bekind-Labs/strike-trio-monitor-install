// The Dev's ready command a panel Reject opens (#200039728): ready-<dev>.command of a registered Dev, by its real path,
// only when it sits directly in the project's own commands folder (links resolved first) — the rule run-action.ts keeps
// for every command a next action names. null when it is not there.
import { realpathSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Project } from "./config.ts";

export function readyFileOf(project: Project, dev: string): string | null {
  if (!project.devs.includes(dev)) return null;
  try {
    const folder = join(realpathSync(project.repo), "commands");
    const file = realpathSync(join(folder, `ready-${dev}.command`));
    return dirname(file) === folder && statSync(file).isFile() ? file : null;
  } catch {
    return null; // missing
  }
}
