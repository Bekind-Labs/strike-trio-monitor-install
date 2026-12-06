// Reject from the panel (#200039728). The phone names only whose story it is; the runner checks it may be rejected the
// way it checks an Accept (panel-accept.ts) — the Dev's current story, merged and on acceptance, acceptance opened for
// that merge (a Mac-side story needs none), and Tracker Boot says Delivered when read right now. Only a Delivered
// story: Bugs and Chores that end without a merge are rejected in the PM session.
// Then the project's helper moves the tracker to Rejected (accept-story.mjs --reject) and leaves the track and the
// story map as they are — the same story is redone — and the PM session hears "❌ rejected #<story> on the panel",
// keyed rejected:<story>:<merge sha>. A failure changes nothing and both the panel and the PM session hear why.
// Then the runner runs the Dev's ready as it would any time. Whether the Dev starts is ready-guard's call: it stops a
// Rejected story until a comment newer than its merge says why (PM decision on the story) — no waiting here.
import type { ActionResponse } from "../src/monitor/wire.ts";
import type { Project } from "./config.ts";
import type { RunAcceptHelper } from "./accept-helper.ts";
import { judgedMergeOf } from "./panel-accept.ts";
import { panelRecords, tellPm } from "./panel-events.ts";
import type { CardOf } from "./tracks.ts";
import type { FetchStatus } from "./tracker-boot.ts";

// openReady: opens the Dev's ready-<dev>.command as Finder would; false when it is not there or did not open.
export type PanelRejectOptions = {
  projects: () => Project[];
  cardOf: CardOf;
  fetchStatus: FetchStatus;
  isOpened: (product: string, dev: string, sha: string) => boolean;
  isMacSide: (product: string, dev: string, story: number) => boolean;
  runReject: RunAcceptHelper;
  openReady: (project: Project, dev: string) => Promise<boolean>;
  now: () => number;
  log: (line: string) => void;
};

const DELIVERED = "Delivered";
const ACCEPTED = "Accepted";

const refused = (error: Extract<ActionResponse, { ok: false }>["error"]): ActionResponse => ({ ok: false, error });

export function createPanelReject({ projects, cardOf, fetchStatus, isOpened, isMacSide, runReject, openReady, now, log }: PanelRejectOptions) {
  const sending = new Set<string>();
  const projectOf = (product: string, dev: string) => projects().find((p) => p.product === product && p.devs.includes(dev));
  // Whether this merge of the story was already rejected on the panel.
  const wasRejected = (repo: string, story: number, sha: string) => panelRecords(repo, "rejected").some((r) => r.story === String(story) && r.what === sha);

  async function judge(project: Project, dev: string, story: number, sha: string): Promise<ActionResponse> {
    const status = await fetchStatus(story);
    if (status === null) return refused("status-unknown");
    if (status === ACCEPTED) return refused("already-ran");
    if (status !== DELIVERED) return refused("not-pending");
    const where = `${project.product} · ${dev}'s #${story}`;
    const done = await runReject(project.repo, dev, story);
    if (!done.ok) {
      log(`❌ The panel Reject of ${where} failed: ${done.reason}`);
      tellPm(project.repo, { key: `reject-failed:${story}:${now()}`, text: `❌ panel Reject of #${story} failed: ${done.reason}` }, now(), log);
      return refused(done.noKey ? "no-tracker-key" : "failed");
    }
    log(`❌ Rejected ${where} from the panel (${sha.slice(0, 7)})`);
    tellPm(project.repo, { key: `rejected:${story}:${sha}`, text: `❌ rejected #${story} on the panel` }, now(), log);
    // Rejected stands either way; a ready that did not open is pressed again from the PM session's READY.
    if (!(await openReady(project, dev))) log(`⚠️ ${where} was rejected, but ready-${dev}.command did not open`);
    return { ok: true };
  }

  return {
    async reject(product: string, dev: string, story: number): Promise<ActionResponse> {
      const project = projectOf(product, dev);
      const macSide = project !== undefined && isMacSide(product, dev, story);
      const sha = project ? judgedMergeOf(cardOf, project, dev, story, macSide) : null;
      if (!project || !sha) return refused("not-pending");
      if (!macSide && !isOpened(product, dev, sha)) return refused("not-opened");
      if (wasRejected(project.repo, story, sha)) return refused("already-ran");
      const key = JSON.stringify([product, dev, story]);
      if (sending.has(key)) return refused("busy");
      sending.add(key);
      try {
        return await judge(project, dev, story, sha);
      } finally {
        sending.delete(key);
      }
    },
  };
}
