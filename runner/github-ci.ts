// Asks GitHub how a Dev's open PR's CI is going (#200039303): the check runs of the PR's head commit, through
// the same read-only requests and bot token as the open-PR reader. No `gh`, no Actions minutes. Anything it
// cannot read is "unreadable", and the card stays at "PR open".
import { prChecksOf, type ReadPrChecks } from "../commands/lib/stage-watch.mjs";
export type { ReadPrChecks };
import { askGitHub, askOpenPulls, type GitHubOptions } from "./github-pr.ts";

// since: when the earliest check started (running), or when the last one completed (passed, failed).
export type CiState = { state: "running" | "passed" | "failed"; since: number } | { state: "unreadable" };
export type ReadCi = (repo: string, dev: string) => Promise<CiState>;

const UNREADABLE: CiState = { state: "unreadable" };
// The commit goes into the API path, so only a full commit id passes.
const COMMIT = /^[0-9a-f]{40}$/;
// Every conclusion but these blocks the merge gate (commands/lib/ci-gate.mjs).
const PASSING = ["success", "neutral", "skipped"];

type CheckRun = { status?: unknown; conclusion?: unknown; started_at?: unknown; completed_at?: unknown };

const timeOf = (value: unknown) => (typeof value === "string" ? Date.parse(value) : NaN);

function judge(runs: CheckRun[]): CiState {
  const running = runs.some((run) => run.status !== "completed");
  const times = running ? runs.map((run) => timeOf(run.started_at)) : runs.map((run) => timeOf(run.completed_at));
  const known = times.filter(Number.isFinite);
  // No checks yet (CI has not started, or the repo has none), or none with a time.
  if (known.length === 0) return UNREADABLE;
  if (running) return { state: "running", since: Math.min(...known) };
  const failed = runs.some((run) => !PASSING.includes(run.conclusion as string));
  return { state: failed ? "failed" : "passed", since: Math.max(...known) };
}

export function createCiReader(options: GitHubOptions): ReadCi {
  return async (repo, dev) => {
    const pulls = await askOpenPulls(options, repo, dev);
    const head: unknown = Array.isArray(pulls) ? (pulls[0] as { head?: { sha?: unknown } } | undefined)?.head?.sha : null;
    if (typeof head !== "string" || !COMMIT.test(head)) return UNREADABLE;
    const checks = await askGitHub(options, repo, ({ owner, name }) => ({ path: `/repos/${owner}/${name}/commits/${head}/check-runs`, params: { per_page: "100" } }));
    const runs: unknown = (checks as { check_runs?: unknown } | null)?.check_runs;
    return Array.isArray(runs) ? judge(runs as CheckRun[]) : UNREADABLE;
  };
}

// The open PR's CI for the PM session's events file (#200040063): the same check runs, judged the way the
// listener judges them (prChecksOf), so the runner and the listener write the same PR line.
export function createPrChecksReader(options: GitHubOptions): ReadPrChecks {
  return async (repo, head) => {
    if (!COMMIT.test(head)) return { state: "unreadable" };
    return prChecksOf(await askGitHub(options, repo, ({ owner, name }) => ({ path: `/repos/${owner}/${name}/commits/${head}/check-runs`, params: { per_page: "100" } })));
  };
}
