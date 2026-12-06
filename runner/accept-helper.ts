// The runner finishes a panel Accept by running the project's own Accept helper (#200039715): the same
// `node commands/lib/accept-story.mjs <dev> <story>` the PM session runs after Heewon's "Accept" — tracker Accepted,
// then track, then story map, stopping at the first failure. The helper reads its key itself; the runner never
// sees it.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

export const ACCEPT_HELPER = join("commands", "lib", "accept-story.mjs");
// Two Tracker Boot calls of up to 10 s each, and the files: a minute is ample, and the phone is told either way.
const HELPER_WAIT_MS = 60_000;

// noKey: the helper found no TRACKER_BOOT_API_KEY and changed nothing (its exit code 2, NO_KEY_EXIT).
export type AcceptHelperResult = { ok: true; said: string } | { ok: false; reason: string; noKey?: true };
const NO_KEY_EXIT = 2;
export type RunAcceptHelper = (repo: string, dev: string, story: number) => Promise<AcceptHelperResult>;
type Env = NodeJS.ProcessEnv;

// The helper's own "❌ accept-story: …" line, without its prefix.
const reasonOf = (stderr: string, fallback: string) =>
  stderr
    .trim()
    .split("\n")
    .filter(Boolean)
    .at(-1)
    ?.replace(/^❌ accept-story:\s*/, "") || fallback;

// The helper with these words after it, in the project's repo.
const runHelper = (repo: string, args: string[], env: Env): Promise<AcceptHelperResult> => {
  if (!existsSync(join(repo, ACCEPT_HELPER))) return Promise.resolve({ ok: false, reason: `${repo} has no ${ACCEPT_HELPER}` });
  return new Promise((resolve) =>
    execFile(process.execPath, [ACCEPT_HELPER, ...args], { cwd: repo, env, timeout: HELPER_WAIT_MS }, (error, stdout, stderr) =>
      resolve(
        !error
          ? { ok: true, said: String(stdout).trim() }
          : { ok: false, ...(error.code === NO_KEY_EXIT ? { noKey: true as const } : {}), reason: reasonOf(String(stderr), error.message) },
      ),
    ),
  );
};

export const runAcceptHelper = (repo: string, dev: string, story: number, env: Env = process.env) => runHelper(repo, [dev, String(story)], env);
// Reject from the panel (#200039728): the same helper, which then only moves the tracker to Rejected.
export const runRejectHelper = (repo: string, dev: string, story: number, env: Env = process.env) => runHelper(repo, [dev, String(story), "--reject"], env);
