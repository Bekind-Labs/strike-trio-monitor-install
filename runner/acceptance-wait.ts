// Waits for acceptance to serve a merged story (#200039305) — the check approve-and-merge does in the terminal,
// so the phone shows when the wait ended. Acceptance is shared by every Dev of a
// project and moves on with each merge, so it is ready once the commit it serves has the story's merge in it,
// not only while it serves that exact commit.
import { ACCEPTANCE_DEPLOY, ACCEPTANCE_NOT_CONFIRMED, ACCEPTANCE_READY } from "../src/monitor/wire.ts";
import { createDeployWait, DEPLOY_CHECK_MS, DEPLOY_TIMEOUT_MS, type DeployStage } from "./deploy-wait.ts";
import type { ReadVersion } from "./preview-wait.ts";

export const ACCEPTANCE_CHECK_MS = DEPLOY_CHECK_MS;
export const ACCEPTANCE_TIMEOUT_MS = DEPLOY_TIMEOUT_MS;
// Whether the served commit has sha in it, read from the project's git.
export type Contains = (repo: string, sha: string, served: string) => Promise<boolean>;
export type AcceptanceWhere = { acceptance: string; repo: string; dev: string };
export type AcceptanceWait = { stageOf(where: AcceptanceWhere, sha: string): DeployStage };

const STAGES = { deploy: ACCEPTANCE_DEPLOY, ready: ACCEPTANCE_READY, notConfirmed: ACCEPTANCE_NOT_CONFIRMED };

// One slot per Dev on an acceptance: two merged stories wait side by side.
export function createAcceptanceWait({ readVersion, contains, now }: { readVersion: ReadVersion; contains: Contains; now: () => number }): AcceptanceWait {
  const wait = createDeployWait({ stages: STAGES, now });
  return {
    stageOf: ({ acceptance, repo, dev }, sha) =>
      wait.stageOf(JSON.stringify([acceptance, dev]), sha, async () => {
        const served = await readVersion(acceptance);
        return served !== null && (served === sha || (await contains(repo, sha, served)));
      }),
  };
}
