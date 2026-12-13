// Reads an APK project's acceptance build (#200040239): the acceptance.yml runs of the merge commit, which
// approve-and-merge judges with gh (commands/lib/acceptance-run.mjs). The runner asks GitHub the way it already
// reads PRs and CI — read-only requests with the Strike Trio bot's token (github-pr.ts) — since a LaunchAgent has no
// gh on its PATH. The repo is the release page's, given as "owner/name".
import type { AcceptanceRun } from "../commands/lib/acceptance-run.mjs";
import type { ReadRuns } from "./acceptance-wait.ts";
import { askGitHub, type GitHubOptions } from "./github-pr.ts";

const WORKFLOW = "acceptance.yml";
// The commit goes into the request, so only a full commit id passes.
const COMMIT = /^[0-9a-f]{40}$/;

type ApiRun = { head_sha?: unknown; status?: unknown; conclusion?: unknown; html_url?: unknown };
const text = (value: unknown) => (typeof value === "string" ? value : "");
const runOf = (run: ApiRun): AcceptanceRun => ({ headSha: text(run.head_sha), status: text(run.status), conclusion: text(run.conclusion), url: text(run.html_url) });

export function createRunsReader({ fetch, token }: Pick<GitHubOptions, "fetch" | "token">): ReadRuns {
  return async (github, sha) => {
    if (!COMMIT.test(sha)) return null;
    // askGitHub checks the name as it checks an origin remote: a name that is not one sends nothing.
    const options = { fetch, token, remoteUrl: async () => `https://github.com/${github}` };
    const answer = await askGitHub(options, github, ({ owner, name }) => ({ path: `/repos/${owner}/${name}/actions/workflows/${WORKFLOW}/runs`, params: { head_sha: sha } }));
    const runs: unknown = (answer as { workflow_runs?: unknown } | null)?.workflow_runs;
    return Array.isArray(runs) ? (runs as ApiRun[]).map(runOf) : null;
  };
}
