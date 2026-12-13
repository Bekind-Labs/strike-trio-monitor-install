// Waits for acceptance to serve a merged story (#200039305) — the check approve-and-merge does in the terminal,
// so the phone shows when the wait ended. Acceptance is shared by every Dev of a
// project and moves on with each merge, so it is ready once the commit it serves has the story's merge in it,
// not only while it serves that exact commit.
import { ACCEPTANCE_DEPLOY, ACCEPTANCE_NOT_CONFIRMED, ACCEPTANCE_READY } from "../src/monitor/wire.ts";
import { judgeAcceptanceRuns, repoFromReleaseUrl, type AcceptanceRun } from "../commands/lib/acceptance-run.mjs";
import { createDeployWait, DEPLOY_CHECK_MS, DEPLOY_TIMEOUT_MS, type DeployCheck, type DeployStage } from "./deploy-wait.ts";
import type { ReadVersion } from "./preview-wait.ts";

export const ACCEPTANCE_CHECK_MS = DEPLOY_CHECK_MS;
export const ACCEPTANCE_TIMEOUT_MS = DEPLOY_TIMEOUT_MS;
// Whether the served commit has sha in it, read from the project's git.
export type Contains = (repo: string, sha: string, served: string) => Promise<boolean>;
// An APK project's acceptance is its GitHub release page (#200040239): the acceptance.yml runs of a commit in
// "owner/name", newest first, or null when they cannot be read.
export type ReadRuns = (github: string, sha: string) => Promise<AcceptanceRun[] | null>;
export type AcceptanceWhere = { acceptance: string; repo: string; dev: string };
export type AcceptanceWait = { stageOf(where: AcceptanceWhere, sha: string): DeployStage };

const STAGES = { deploy: ACCEPTANCE_DEPLOY, ready: ACCEPTANCE_READY, notConfirmed: ACCEPTANCE_NOT_CONFIRMED };

// The run's verdict, judged as approve-and-merge judges it (commands/lib/acceptance-run.mjs). No run yet, or runs
// that cannot be read, count as not yet deployed — the timeout then ends the wait as for a web project.
const CHECK_OF_VERDICT: Record<string, DeployCheck> = { confirmed: true, failed: "failed", pending: "running", none: false };

// One slot per Dev on an acceptance: two merged stories wait side by side.
export function createAcceptanceWait({ readVersion, contains, readRuns, now }: { readVersion: ReadVersion; contains: Contains; readRuns?: ReadRuns; now: () => number }): AcceptanceWait {
  const wait = createDeployWait({ stages: STAGES, now });
  const servesCommit = async (acceptance: string, repo: string, sha: string) => {
    const served = await readVersion(acceptance);
    return served !== null && (served === sha || (await contains(repo, sha, served)));
  };
  const buildOf = async (github: string, sha: string): Promise<DeployCheck> => {
    const runs = readRuns ? await readRuns(github, sha) : null;
    return runs === null ? false : CHECK_OF_VERDICT[judgeAcceptanceRuns(runs, sha).verdict];
  };
  return {
    stageOf: ({ acceptance, repo, dev }, sha) => {
      const github = repoFromReleaseUrl(acceptance);
      return wait.stageOf(JSON.stringify([acceptance, dev]), sha, () => (github ? buildOf(github, sha) : servesCommit(acceptance, repo, sha)));
    },
  };
}
