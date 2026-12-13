// The PM session's "opened PR" line, the open PR it names and that PR's CI (#200039680, moved out of
// stage-watch.mjs, which runs it; CI from GitHub since #200040063). Node built-ins only, like stage-watch.mjs: Strike Trio copies both files to every project.
import { execFile } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const GIT_TIMEOUT_MS = 5000;

// The PR line is written anyway this long after the PR opened when its CI result could not be read — no checks
// showed up, GitHub could not be asked, or CI still runs past its own 15-minute limit.
export const PR_WAIT_MS = 25 * 60_000;

// Whether the project runs CI on its PRs: a workflow under .github/workflows that runs on pull_request. Without
// one the PR line is written as soon as the PR is seen open (#200039684, #200040063).
const WORKFLOW = /\.ya?ml$/;
const ON_PULL_REQUEST = /\bpull_request\b/;

export function hasPrCi(repo) {
  const folder = join(repo, ".github", "workflows");
  try {
    return readdirSync(folder).some((name) => WORKFLOW.test(name) && ON_PULL_REQUEST.test(readFileSync(join(folder, name), "utf8")));
  } catch {
    return false; // No workflows folder: no CI.
  }
}

// ci: null in a project without CI, the done checks (prChecksOf) once CI finished, or "not found" when PR_WAIT_MS
// passed without them. The CI result comes from GitHub, not from a Dev report: the PR button opens the PR and
// the Dev sends none (#200040063).
export function prEventOf(dev, story, number, ci = null) {
  return { key: prKey(story, number), text: `${dev} opened PR #${number} for #${story}${ciNote(ci)}` };
}

function ciNote(ci) {
  if (ci === null) return "";
  if (ci === "not found") return " — CI result not found";
  return ci.failed.length === 0 ? " — CI: ✅" : ` — CI: ❌ ${ci.failed.join(", ")}`;
}

export const prKey = (story, number) => `pr:${story}:${number}`;

// --- The open PR. The listener asks GitHub through the PM Mac's own gh login: no token file is read. The runner
// passes its own reader (the bot token) to createPmEventWatch and shares the rest.

// Owner and repo names go into the API path, so only GitHub's own name characters pass. The repo name is lazy so
// a trailing ".git" is left out of it.
const NAME = "[A-Za-z0-9_.-]+";
const GITHUB_REMOTE = new RegExp(`^(?:https://github\\.com/|git@github\\.com:|ssh://git@github\\.com/)(${NAME})/(${NAME}?)(?:\\.git)?$`);

export function parseGitHubRemote(url) {
  const match = GITHUB_REMOTE.exec(url.trim());
  if (!match || [match[1], match[2]].some((part) => part === "." || part === "..")) return null;
  return { owner: match[1], name: match[2] };
}

export function remoteUrlOf(repo) {
  return new Promise((resolve) => {
    execFile("git", ["-C", repo, "remote", "get-url", "origin"], { timeout: GIT_TIMEOUT_MS }, (error, stdout) => resolve(error ? null : stdout.trim()));
  });
}

const UNREADABLE = { state: "unreadable" };
// The head commit goes into the checks' API path, so only a full commit id passes.
const COMMIT = /^[0-9a-f]{40}$/;

// GitHub's list of the Dev branch's open PRs (at most one) → the open PR with its number and, when GitHub says,
// when it opened. Anything else is "unreadable", never a crash: no PR event is written then.
export function openPrOf(pulls) {
  if (!Array.isArray(pulls)) return UNREADABLE;
  if (pulls.length === 0) return { state: "none" };
  const number = pulls[0]?.number;
  if (!(Number.isInteger(number) && number > 0)) return UNREADABLE;
  // When it opened: the PR line waits for a report newer than that (#200039680).
  const openedAt = Date.parse(pulls[0]?.created_at);
  // Its head commit: the checks the PR line waits for are that commit's (#200040063).
  const head = pulls[0]?.head?.sha;
  return { state: "open", number, ...(Number.isNaN(openedAt) ? {} : { openedAt }), ...(typeof head === "string" && COMMIT.test(head) ? { head } : {}) };
}

// --- The open PR's CI (#200040063): its head commit's check runs.

// What `gh pr checks` files under "skipping": they neither hold the PR line nor count as its result.
const SKIPPING = ["skipped", "neutral"];
// CI is the project's pull-request workflows, run by GitHub Actions. Until one of its checks shows up the PR line
// waits, so a Netlify check that finished first does not end it early.
const CI_APP = "github-actions";

// GitHub's check runs of the head commit → { state: "done", failed: [names] } once no counted check is pending,
// "pending" while one is, "none" before any CI check showed up, "unreadable" for anything else.
export function prChecksOf(body) {
  const runs = body?.check_runs;
  if (!Array.isArray(runs)) return UNREADABLE;
  const counted = runs.filter((run) => !(run?.status === "completed" && SKIPPING.includes(run?.conclusion)));
  if (!counted.some((run) => run?.app?.slug === CI_APP)) return { state: "none" };
  if (counted.some((run) => run?.status !== "completed")) return { state: "pending" };
  const failed = counted.filter((run) => run.conclusion !== "success").map((run) => String(run.name));
  return { state: "done", failed: [...new Set(failed)] };
}

const GH_TIMEOUT_MS = 10_000;

function runGhCli(args) {
  return new Promise((resolve) => {
    execFile("gh", args, { timeout: GH_TIMEOUT_MS }, (error, stdout) => resolve({ ok: !error, out: String(stdout ?? "") }));
  });
}

// One read-only gh api ask about the project's GitHub repo: the parsed answer, or UNREADABLE without running gh
// when origin is not on GitHub.
async function askGh(runGh, remoteUrl, repo, argsOf) {
  const remote = await remoteUrl(repo);
  const github = remote === null ? null : parseGitHubRemote(remote);
  if (!github) return UNREADABLE;
  const answer = await runGh(["api", "-X", "GET", ...argsOf(github)]);
  if (!answer.ok) return UNREADABLE;
  try {
    return JSON.parse(answer.out);
  } catch {
    return UNREADABLE;
  }
}

export function createGhOpenPrReader({ runGh = runGhCli, remoteUrl = remoteUrlOf } = {}) {
  return async (repo, dev) => {
    const pulls = await askGh(runGh, remoteUrl, repo, ({ owner, name }) => [`repos/${owner}/${name}/pulls`, "-f", "state=open", "-f", `head=${owner}:dev-${dev}`, "-f", "per_page=1"]);
    return pulls === UNREADABLE ? UNREADABLE : openPrOf(pulls);
  };
}

export function createGhPrChecksReader({ runGh = runGhCli, remoteUrl = remoteUrlOf } = {}) {
  return async (repo, head) => {
    if (!COMMIT.test(head)) return UNREADABLE;
    const checks = await askGh(runGh, remoteUrl, repo, ({ owner, name }) => [`repos/${owner}/${name}/commits/${head}/check-runs`, "-f", "per_page=100"]);
    return checks === UNREADABLE ? UNREADABLE : prChecksOf(checks);
  };
}
