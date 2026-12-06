// Waits for a Dev's preview to serve the commit the Dev pushed (#200039304) — the same check as
// commands/lib/wait-preview.sh: the preview's /version.txt against the pushed commit.
import { PREVIEW_DEPLOY, PREVIEW_NOT_CONFIRMED, PREVIEW_READY } from "../src/monitor/wire.ts";
import { createDeployWait, DEPLOY_CHECK_MS, DEPLOY_TIMEOUT_MS, type DeployStage } from "./deploy-wait.ts";

export const PREVIEW_CHECK_MS = DEPLOY_CHECK_MS;
export const PREVIEW_TIMEOUT_MS = DEPLOY_TIMEOUT_MS;
const TIMEOUT_MS = 5000;

export type PreviewStage = DeployStage;
// The commit a site serves, or null when it cannot tell (no file, HTML fallback, offline).
export type ReadVersion = (siteUrl: string) => Promise<string | null>;
export type PreviewWait = { stageOf(previewUrl: string, sha: string): PreviewStage };

const PREVIEW_STAGES = { deploy: PREVIEW_DEPLOY, ready: PREVIEW_READY, notConfirmed: PREVIEW_NOT_CONFIRMED };

// One slot per preview: a new push to it starts over.
export function createPreviewWait({ readVersion, now }: { readVersion: ReadVersion; now: () => number }): PreviewWait {
  const wait = createDeployWait({ stages: PREVIEW_STAGES, now });
  return { stageOf: (previewUrl, sha) => wait.stageOf(previewUrl, sha, async () => (await readVersion(previewUrl)) === sha) };
}

export function createVersionReader(fetch: typeof globalThis.fetch): ReadVersion {
  return async (siteUrl) => {
    try {
      const response = await fetch(`${siteUrl.replace(/\/+$/, "")}/version.txt`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) return null;
      const served = (await response.text()).trim();
      // An SPA fallback answers every path with its HTML: no version marker on this site.
      return served && !served.startsWith("<") ? served : null;
    } catch {
      return null;
    }
  };
}
