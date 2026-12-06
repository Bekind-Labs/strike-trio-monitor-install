// Finder declines waiting to be told to their Dev (#200039727). decline-<dev>.command, double-clicked in Finder and
// submitted on the PM's fingerprint, leaves tell_dev in <repo>/.strike-trio/ran/<dev>.json; the phone path does not
// (the runner tells the Dev itself there). Read-only, like next-actions.ts: the runner never writes the project's files.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Project } from "./config.ts";

// What a Finder decline's ran file asks (#200039727): tell this Dev about the review on this PR — or null for anything
// else (a phone decline, another command, another Dev's file, a file we cannot read).
export type FinderDecline = { pr: number; action: string; at: number };
export function finderDeclineOf(ranText: string | null, dev: string): FinderDecline | null {
  if (ranText === null) return null;
  try {
    const ran = JSON.parse(ranText) as { command?: unknown; at?: unknown; tell_dev?: { pr?: unknown; action?: unknown } };
    const at = typeof ran.at === "string" ? Date.parse(ran.at) : NaN;
    const { pr, action } = ran.tell_dev ?? {};
    if (ran.command !== `decline-${dev}.command` || Number.isNaN(at)) return null;
    if (!Number.isInteger(pr) || (pr as number) <= 0 || typeof action !== "string" || action === "") return null;
    return { pr: pr as number, action, at };
  } catch {
    return null;
  }
}

function readOrNull(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null; // Nothing ran yet.
  }
}

// Every registered Dev's Finder decline, as the ran files say now. Run-action decides which are new.
export function finderDeclines(projects: Project[]): { project: Project; dev: string; told: FinderDecline }[] {
  return projects.flatMap((project) =>
    project.devs.flatMap((dev) => {
      const told = finderDeclineOf(readOrNull(join(project.repo, ".strike-trio", "ran", `${dev}.json`)), dev);
      return told === null ? [] : [{ project, dev, told }];
    }),
  );
}
