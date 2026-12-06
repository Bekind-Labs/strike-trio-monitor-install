// Asks GitHub when a Dev's open PR last got a review asking for changes (#200039665) — what decline-<dev>.command
// submits — through the same read-only requests and bot token as the open-PR reader. The track card then says the
// Dev is developing again until the Dev pushes after it.
import { NO_FEEDBACK } from "./tracker-boot.ts";
import { askGitHub, createOpenPrReader, type GitHubOptions, type ReadChangesRequested } from "./github-pr.ts";

type Review = { state?: unknown; submitted_at?: unknown };

const CHANGES_REQUESTED = "CHANGES_REQUESTED";

function lastChangesRequested(reviews: Review[]): number {
  const times = reviews.filter((review) => review.state === CHANGES_REQUESTED).map((review) => (typeof review.submitted_at === "string" ? Date.parse(review.submitted_at) : NaN));
  const known = times.filter(Number.isFinite);
  return known.length === 0 ? NO_FEEDBACK : Math.max(...known);
}

// Anything it cannot read (no token, no open PR, a failed ask) is null, and the card follows the push as before.
export function createChangesRequestedReader(options: GitHubOptions): ReadChangesRequested {
  const readOpenPr = createOpenPrReader(options);
  return async (repo, dev) => {
    const pr = await readOpenPr(repo, dev);
    if (pr.state !== "open") return null;
    const reviews = await askGitHub(options, repo, ({ owner, name }) => ({ path: `/repos/${owner}/${name}/pulls/${pr.number}/reviews`, params: { per_page: "100" } }));
    return Array.isArray(reviews) ? lastChangesRequested(reviews as Review[]) : null;
  };
}
