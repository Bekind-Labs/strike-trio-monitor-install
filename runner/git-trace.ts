// Reads how far a Dev's current story got from the project's own git refs (#200039379). The reading itself
// lives in commands/lib/stage-watch.mjs (#200039545), which the PM session's listener runs without the runner;
// the track card reads the same trace. Works the same for every registered Strike Trio project.
import { execFile } from "node:child_process";
import { readTraceDetail, type Trace } from "../commands/lib/stage-watch.mjs";

export { readTraceDetail, type ReadTraceDetail, type Trace, type TraceDetail } from "../commands/lib/stage-watch.mjs";
export type ReadTrace = (repo: string, dev: string, storyId: number) => Promise<Trace | null>;

const TIMEOUT_MS = 5000;

export const readTrace: ReadTrace = async (repo, dev, storyId) => (await readTraceDetail(repo, dev, storyId))?.trace ?? null;

function git(repo: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    execFile("git", ["-C", repo, ...args], { timeout: TIMEOUT_MS }, (error) => resolve(!error));
  });
}

// Whether served (a commit a site says it serves, from the network) has sha in it (#200039305). Only a commit id
// reaches git, so the network's answer can never become an option; a commit the repo has not fetched is false.
export async function containsCommit(repo: string, sha: string, served: string): Promise<boolean> {
  if (!/^[0-9a-f]{7,40}$/.test(served)) return false;
  return git(repo, ["merge-base", "--is-ancestor", sha, served]);
}


// When a commit was made (ms since epoch) — the merge's, for a comment made after it (#200039728). Only a commit id
// reaches git. null when git cannot tell.
export type ReadCommitAt = (repo: string, sha: string) => Promise<number | null>;
export const readCommitAt: ReadCommitAt = (repo, sha) =>
  new Promise((resolve) => {
    if (!/^[0-9a-f]{7,40}$/.test(sha)) return resolve(null);
    execFile("git", ["-C", repo, "log", "-1", "--format=%ct", sha], { timeout: TIMEOUT_MS }, (error, out) => {
      const at = Number(String(out).trim()) * 1000;
      resolve(!error && Number.isFinite(at) && at > 0 ? at : null);
    });
  });
