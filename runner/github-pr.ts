// Asks GitHub whether a Dev's PR is open (#200039384). Works for every registered project: the repo comes
// from the project's own `git remote get-url origin`, so config.json needs nothing new. The token is the
// Strike Trio bot's DEVBOT_TOKEN in ~/.strike-trio/.env (the one pr.sh opens PRs with; the bot is invited to
// every project repo). It is read when needed, kept in memory only, sent only to api.github.com and only
// with read requests — never copied into config.json, a repo, a log or the phone.
import { readFileSync } from "node:fs";
import { openPrOf, parseGitHubRemote, type ReadOpenPr } from "../commands/lib/stage-watch.mjs";

export type PrState = "open" | "none" | "unreadable";
// openedAt: when the open PR was created (ms since epoch), when GitHub says (#200039764).
export type PrAnswer = { state: PrState; openedAt?: number };
export type ReadPr = (repo: string, dev: string) => Promise<PrAnswer>;
// When the Dev's open PR last got a review asking for changes (ms since epoch): NO_FEEDBACK when it has none, null
// when it cannot be read (#200039665).
export type ReadChangesRequested = (repo: string, dev: string) => Promise<number | null>;

export const GITHUB_API_URL = "https://api.github.com";
const TIMEOUT_MS = 5000;
const TOKEN_LINE = /^DEVBOT_TOKEN=(.*)$/m;

export function readBotToken(envFile: string): string | null {
  try {
    const token = TOKEN_LINE.exec(readFileSync(envFile, "utf8"))?.[1].trim();
    return token || null;
  } catch {
    return null; // No env file: pushed cards show "Status unknown", the rest as before.
  }
}

// The remote's owner and name, and the PR list's reading, are shared with the PM session's listener
// (commands/lib/stage-watch.mjs, #200039545).
export { parseGitHubRemote, remoteUrlOf } from "../commands/lib/stage-watch.mjs";

export type GitHubOptions = { fetch: typeof globalThis.fetch; token: () => string | null; remoteUrl: (repo: string) => Promise<string | null> };

export type { OpenPr, ReadOpenPr } from "../commands/lib/stage-watch.mjs";

// One read request to the GitHub API about a project's repo: the parsed body, or null on any failure — and
// null without sending anything when there is no token or the origin is not on GitHub.
// request gets the repo's owner and name, already checked to be GitHub name characters.
type GitHubRepo = { owner: string; name: string };
type GitHubRequest = { path: string; params?: Record<string, string> };
export async function askGitHub({ fetch, token, remoteUrl }: GitHubOptions, repo: string, request: (github: GitHubRepo) => GitHubRequest): Promise<unknown> {
  const key = token();
  const remote = await remoteUrl(repo);
  const github = remote === null ? null : parseGitHubRemote(remote);
  if (!key || !github) return null;
  const { path, params = {} } = request(github);
  const url = new URL(`${GITHUB_API_URL}${path}`);
  url.search = new URLSearchParams(params).toString();
  try {
    const response = await fetch(url.toString(), {
      headers: { authorization: `Bearer ${key}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "strike-trio-monitor" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

// GitHub's list of the Dev branch's open PRs (at most one), or null.
export const askOpenPulls = (options: GitHubOptions, repo: string, dev: string) =>
  askGitHub(options, repo, ({ owner, name }) => ({ path: `/repos/${owner}/${name}/pulls`, params: { state: "open", head: `${owner}:dev-${dev}`, per_page: "1" } }));

// The open PR with its number (#200039419): the PM session's event names the PR. Any failure is
// "unreadable", never a crash: the pushed card then shows "Status unknown" and no event is written.
export function createOpenPrReader(options: GitHubOptions): ReadOpenPr {
  return async (repo, dev) => openPrOf(await askOpenPulls(options, repo, dev));
}

export function createPrReader(options: GitHubOptions): ReadPr {
  const readOpenPr = createOpenPrReader(options);
  return async (repo, dev) => {
    const pr = await readOpenPr(repo, dev);
    return pr.state === "open" && pr.openedAt !== undefined ? { state: "open", openedAt: pr.openedAt } : { state: pr.state };
  };
}
