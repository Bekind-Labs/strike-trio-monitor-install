// Whether a Dev's worktree holds work that is on no remote branch (#200039872): a commit unreachable from every
// remote branch, or an uncommitted change. A Chore with nothing pushed to its Dev branch is report-only — its message
// stop the report to accept — only when this says no: a Dev still holding local work is still working on it. A
// spike's code is pushed to spike/<story> (local rule 2026-12-05), so it passes. Local git only, no fetch, no writes.
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { basename, join } from "node:path";

// true: there is work on no remote branch; false: there is none; null: the worktree cannot be read — never report-only.
export type ReadUnpushed = (repo: string, dev: string) => Promise<boolean | null>;

const TIMEOUT_MS = 5000;

// Where ready-<dev>.command puts the Dev's worktree: <worktrees>/<project folder name>-<dev>.
export const worktreeOf = (repo: string, dev: string, worktreesDir: string) => join(worktreesDir, `${basename(repo)}-${dev}`);
export const WORKTREES_DIR = join(homedir(), "Developer", "Worktrees");

function gitOut(dir: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("git", ["-C", dir, ...args], { timeout: TIMEOUT_MS }, (error, out) => resolve(error ? null : String(out)));
  });
}

export function createReadUnpushed({ worktreesDir = WORKTREES_DIR }: { worktreesDir?: string } = {}): ReadUnpushed {
  return async (repo, dev) => {
    const dir = worktreeOf(repo, dev, worktreesDir);
    const [unpushed, changes] = await Promise.all([gitOut(dir, ["log", "HEAD", "--not", "--remotes", "--format=%H", "-1"]), gitOut(dir, ["status", "--porcelain"])]);
    if (unpushed === null || changes === null) return null;
    return unpushed.trim() !== "" || changes.trim() !== "";
  };
}
