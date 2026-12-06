// How far a Dev's current story got, from the project's own git refs (#200039379, #200039545). Split out of
// stage-watch.mjs (#200039677); stage-watch.mjs re-exports it, so the runner and the listener import it from there.
// Node built-ins only, like the files beside it: Strike Trio copies them together.
import { execFile } from "node:child_process";

// --- The git trace: read-only, no fetch, no network, no writes. Dev worktrees share the project's .git, so a
// Dev's push moves origin/dev-<dev> there, and approve-and-merge's fetch after the merge moves origin/main and
// syncs the remote Dev branch back to main.

const GIT_TIMEOUT_MS = 5000;
const MAIN = "refs/remotes/origin/main";

function git(repo, args) {
  return new Promise((resolve) => {
    execFile("git", ["-C", repo, ...args], { timeout: GIT_TIMEOUT_MS }, (error, stdout) => resolve({ ok: !error, out: stdout.trim() }));
  });
}

// The commit goes with the trace: the Dev branch's tip for a push, so a re-push after review is a new event, and
// main's squash commit for a merge. A push also says when the Dev branch moved to its tip (at, ms) — the Dev's
// report and preview must be newer than that. null when main cannot be read (not a repo, never fetched, git failed).
export async function readTraceDetail(repo, dev, storyId) {
  if (!(await git(repo, ["rev-parse", "--verify", "--quiet", MAIN])).ok) return null;

  const merge = await findSquash(repo, storyId);
  if (!merge.ok) return null;

  const branch = `refs/remotes/origin/dev-${dev}`;
  const tip = await git(repo, ["rev-parse", "--verify", "--quiet", branch]);
  // Never pushed yet (a new project's first story).
  if (!tip.ok) return merge.out ? { trace: "merged", sha: merge.out } : { trace: "none", sha: null };
  const ahead = await git(repo, ["rev-list", "--count", `${MAIN}..${branch}`]);
  if (!ahead.ok) return null;
  const pushed = Number(ahead.out) > 0;

  if (merge.out) {
    // Ahead of main and built on the merge: a fix pushed after a Reject (#200039546). Ahead without the merge in
    // it is the branch before approve-and-merge synced it to main — still merged.
    const reworked = pushed && (await git(repo, ["merge-base", "--is-ancestor", merge.out, branch])).ok;
    if (!reworked) return { trace: "merged", sha: merge.out };
  }
  return pushed ? { trace: "pushed", sha: tip.out, at: await movedAt(repo, branch) } : { trace: "none", sha: null };
}

// The story's squash commit on main: its subject ends in "(#<id>)" (commands/lib/pr-title.mjs), and the ")" keeps
// #507 from matching #5070. --grep searches the whole message, so it only narrows the search — a later story's
// number in an older commit's body is not its merge (#200039674).
async function findSquash(repo, storyId) {
  const tag = `(#${storyId})`;
  const found = await git(repo, ["log", "--format=%H %s", "--fixed-strings", `--grep=${tag}`, MAIN]);
  if (!found.ok) return found;
  const line = found.out.split("\n").find((entry) => entry.endsWith(tag));
  return { ok: true, out: line ? line.slice(0, line.indexOf(" ")) : "" };
}

// When the remote-tracking ref last moved: git logs every push and fetch that moves it. Without a log entry
// (logging off), the tip's commit time.
async function movedAt(repo, branch) {
  const logged = await git(repo, ["log", "-g", "-1", "--date=unix", "--format=%gd", branch]);
  const seconds = /@\{(\d+)\}$/.exec(logged.out)?.[1] ?? (await git(repo, ["log", "-1", "--format=%ct", branch])).out;
  const at = Number(seconds) * 1000;
  return Number.isFinite(at) && at > 0 ? at : null;
}
