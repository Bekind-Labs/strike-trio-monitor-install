// The PM session's "opened PR" line and the open PR it names (#200039680, moved out of stage-watch.mjs, which
// runs it). Node built-ins only, like stage-watch.mjs: Strike Trio copies both files to every project.
import { execFile } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const GIT_TIMEOUT_MS = 5000;

// The Dev reports a PR after its CI finished, waiting up to 20 minutes (track file, "PR을 연 뒤"): the line is
// written anyway this long after the PR opened, saying the report was not found.
export const PR_WAIT_MS = 25 * 60_000;

// The CI result a PR report gives on its "CI:" line, or null for a report without one.
export function ciOf(reportText) {
  return /^CI:[ \t]*(\S.*?)[ \t]*$/m.exec(reportText)?.[1] ?? null;
}

// Whether the project runs CI on its PRs: a workflow under .github/workflows that runs on pull_request. Decided
// from the project, not the Dev's report — a Dev that speaks before CI finishes sends no "CI:" line (#200039684).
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

// The Dev's report counts for the PR line when it came after the PR opened and, in a project with CI, carries the
// CI result. Anything the Dev says before CI finishes is not the PR report (#200039684).
export function isPrReport(report, openedAt, ci) {
  return report !== null && report.at > openedAt && (!ci || ciOf(report.text) !== null);
}

// report: the Dev's PR report (isPrReport), or null when none came in PR_WAIT_MS. ci: whether the project has CI.
export function prEventOf(dev, story, number, report, ci = false) {
  const result = report ? ciOf(report.text) : null;
  const note = report ? (result ? ` — CI: ${result}` : "") : ci ? " — CI report not found" : " — report not found";
  return { key: prKey(story, number), text: `${dev} opened PR #${number} for #${story}${note}` };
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

// GitHub's list of the Dev branch's open PRs (at most one) → the open PR with its number and, when GitHub says,
// when it opened. Anything else is "unreadable", never a crash: no PR event is written then.
export function openPrOf(pulls) {
  if (!Array.isArray(pulls)) return UNREADABLE;
  if (pulls.length === 0) return { state: "none" };
  const number = pulls[0]?.number;
  if (!(Number.isInteger(number) && number > 0)) return UNREADABLE;
  // When it opened: the PR line waits for a report newer than that (#200039680).
  const openedAt = Date.parse(pulls[0]?.created_at);
  return Number.isNaN(openedAt) ? { state: "open", number } : { state: "open", number, openedAt };
}

const GH_TIMEOUT_MS = 10_000;

function runGhCli(args) {
  return new Promise((resolve) => {
    execFile("gh", args, { timeout: GH_TIMEOUT_MS }, (error, stdout) => resolve({ ok: !error, out: String(stdout ?? "") }));
  });
}

export function createGhOpenPrReader({ runGh = runGhCli, remoteUrl = remoteUrlOf } = {}) {
  return async (repo, dev) => {
    const remote = await remoteUrl(repo);
    const github = remote === null ? null : parseGitHubRemote(remote);
    if (!github) return UNREADABLE;
    const { owner, name } = github;
    const answer = await runGh(["api", "-X", "GET", `repos/${owner}/${name}/pulls`, "-f", "state=open", "-f", `head=${owner}:dev-${dev}`, "-f", "per_page=1"]);
    if (!answer.ok) return UNREADABLE;
    try {
      return openPrOf(JSON.parse(answer.out));
    } catch {
      return UNREADABLE;
    }
  };
}
