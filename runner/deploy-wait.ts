// Waits for a site to serve a commit (#200039304, #200039305): the preview after a push, acceptance after a merge.
// A phone poll never waits: the check runs in the background at most once every DEPLOY_CHECK_MS per slot, and
// stops for a commit once it is deployed. No token: the sites are public.

export const DEPLOY_CHECK_MS = 10_000;
// wait-preview.sh gives up after 10 minutes too. The checks go on after it: a late deploy still turns ready.
export const DEPLOY_TIMEOUT_MS = 10 * 60_000;

// The card's words for each step of one kind of wait.
export type DeployStages = { deploy: string; ready: string; notConfirmed: string };
// since: when the commit was first seen (deploy, not confirmed) or when the site first showed it (ready).
export type DeployStage = { stage: string; since: number };
// slot: who is waiting — a new commit in the same slot starts over, so old commits are not kept.
// isDeployed: whether the site serves the commit now; a failed check counts as not yet.
export type DeployWait = { stageOf(slot: string, sha: string, isDeployed: () => Promise<boolean>): DeployStage };

type Entry = { sha: string; seenAt: number; readyAt: number | null; askedAt: number | null; asking: boolean };

export function createDeployWait({ stages, now }: { stages: DeployStages; now: () => number }): DeployWait {
  const entries = new Map<string, Entry>();

  function ask(entry: Entry, isDeployed: () => Promise<boolean>) {
    entry.asking = true;
    entry.askedAt = now();
    void isDeployed()
      .then((deployed) => void (deployed && entry.readyAt === null && (entry.readyAt = now())))
      .catch(() => {})
      .finally(() => (entry.asking = false));
  }

  return {
    stageOf(slot, sha, isDeployed) {
      let entry = entries.get(slot);
      if (!entry || entry.sha !== sha) entries.set(slot, (entry = { sha, seenAt: now(), readyAt: null, askedAt: null, asking: false }));
      const due = entry.askedAt === null || now() - entry.askedAt >= DEPLOY_CHECK_MS;
      if (entry.readyAt === null && due && !entry.asking) ask(entry, isDeployed);
      if (entry.readyAt !== null) return { stage: stages.ready, since: entry.readyAt };
      if (now() - entry.seenAt >= DEPLOY_TIMEOUT_MS) return { stage: stages.notConfirmed, since: entry.seenAt };
      return { stage: stages.deploy, since: entry.seenAt };
    },
  };
}
