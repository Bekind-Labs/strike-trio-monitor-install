// Accept from the panel (#200039656). The phone names only whose story it is; the runner checks everything else
// itself — the story is that Dev's current one, its merge is on acceptance (or could not be confirmed to be, as when
// the acceptance link is offered), acceptance was opened for that merge through the runner's link, and Tracker Boot
// says Delivered when read right now. A Mac-side story (#200039690) skips the acceptance part: it is checked on the
// Mac, so merged is enough and nothing need be opened. Then it writes the record, and that is the whole Accept: one line in the
// project's events file the PM session already hears, keyed accepted:<story>:<merge sha> (adopted 2026-12-05).
// #200039715: the runner then finishes the Accept itself with the project's Accept helper (accept-helper.ts) —
// tracker Accepted, track, story map — and the line only tells the PM session "✅ accepted #<story> (panel)". A helper
// that fails leaves an accept-failed line instead, so the PM session can tell Heewon, and the phone hears "failed".
// A Chore goes Started → Accepted (#200039700): merged and still Started, it is accepted like a Delivered story. A
// Chore with nothing pushed — a spike — ends with a report only: the Dev's message stop on it is the report, and its
// Accept is keyed accepted:<story>:<message id> instead.
import { panelRecords, tellPm } from "./panel-events.ts";
import { ACCEPTANCE_DEPLOY, ACCEPTANCE_NOT_CONFIRMED, ACCEPTANCE_READY, type ActionResponse } from "../src/monitor/wire.ts";
import type { StopReport } from "../src/monitor/types.ts";
import type { Project } from "./config.ts";
import { awaitsAccept, currentStory, whereOf, type CardOf } from "./tracks.ts";
import type { FetchStatus, FetchType } from "./tracker-boot.ts";
import type { RunAcceptHelper } from "./accept-helper.ts";

// isOpened: whether acceptance was opened for this Dev's merge through the runner's link (acceptance-opens.ts).
// isMacSide: whether the story's "PR해" had nothing to see on screen (mac-side.ts, #200039690) — it is checked on the
// Mac, so its Accept needs no acceptance opened, nor acceptance serving the merge.
// askedOf: the id of the Dev's message stop now (asked-stop.mjs, #200039689), or null — a report-only Accept names it.
export type PanelAcceptOptions = {
  projects: () => Project[];
  cardOf: CardOf;
  fetchStatus: FetchStatus;
  fetchType: FetchType;
  askedOf: (product: string, dev: string) => string | null;
  isOpened: (product: string, dev: string, sha: string) => boolean;
  isMacSide: (product: string, dev: string, story: number) => boolean;
  now: () => number;
  log: (line: string) => void;
  runAccept: RunAcceptHelper;
};

// The stages the acceptance link is offered at (tracks.ts): Accept follows the link.
const ACCEPTABLE_STAGES = [ACCEPTANCE_READY, ACCEPTANCE_NOT_CONFIRMED];
// A Mac-side story (#200039690) is merged as soon as acceptance starts deploying it: the Mac's runner follows main.
const MAC_SIDE_STAGES = [ACCEPTANCE_DEPLOY, ...ACCEPTABLE_STAGES];
// The merge a panel judgement — Accept or Reject (#200039728) — would be about, or null when this is not the Dev's
// current story waiting on acceptance.
export function judgedMergeOf(cardOf: CardOf, project: Project, dev: string, story: number, macSide: boolean): string | null {
  if (currentStory(project.repo, dev)?.number !== story) return null;
  const { stage, mergeSha } = cardOf(whereOf(project, dev), story);
  return mergeSha && (macSide ? MAC_SIDE_STAGES : ACCEPTABLE_STAGES).includes(stage) ? mergeSha : null;
}
const ACCEPTED = "Accepted";
const STARTED = "Started";

const refused = (error: Extract<ActionResponse, { ok: false }>["error"]): ActionResponse => ({ ok: false, error });

// The panel's Accept records in the events file, as [time, story, merge sha or report id].
const records = (repo: string) => panelRecords(repo, "accepted");

// When the events file recorded the panel's Accept of this story (ms since epoch), or null when it has none — the
// record is what counts, also after a restart.
function recordedAt(repo: string, story: number): number | null {
  const record = records(repo).find((r) => r.story === String(story));
  if (record === undefined) return null;
  const at = Date.parse(record.at);
  return Number.isNaN(at) ? 0 : at;
}
const hasRecord = (repo: string, story: number) => recordedAt(repo, story) !== null;
// The story a report's Accept was recorded for, or null.
const reportStory = (repo: string, id: string): number | null => {
  const record = records(repo).find((r) => r.what === id);
  return record ? Number(record.story) : null;
};

// What a message stop is to the panel (#200039700): the report of the Dev's current report-only Chore — accepted once
// recorded — or "hidden" once that report was accepted and the Dev moved on; null for any other message.
export type ReportOf = StopReport | "hidden" | null;

// What the Accept is about: a merge, or a report-only Chore's report.
type About = { key: string; shown: string; pending: (status: string, type: string | null) => boolean };
const ofMerge = (sha: string): About => ({ key: sha, shown: sha.slice(0, 7), pending: awaitsAccept });
const ofReport = (id: string): About => ({ key: id, shown: `report ${id}`, pending: (status, type) => status === STARTED && type === "Chore" });

export function createPanelAccept({ projects, cardOf, fetchStatus, fetchType, askedOf, isOpened, isMacSide, now, log, runAccept }: PanelAcceptOptions) {
  const keyOf = (product: string, dev: string, story: number) => JSON.stringify([product, dev, story]);
  const sending = new Set<string>();
  const projectOf = (product: string, dev: string) => projects().find((p) => p.product === product && p.devs.includes(dev));


  // A report-only Chore: the Dev's current story, nothing pushed, and the report is the Dev's message stop now.
  const isReport = (project: Project, dev: string, story: number, id: string) =>
    currentStory(project.repo, dev)?.number === story && cardOf(whereOf(project, dev), story).reportOnly === true && askedOf(project.product, dev) === id;

  // What an Accept is about, or null when there is nothing of this Dev's to accept.
  function aboutOf(project: Project, dev: string, story: number, macSide: boolean, report: string | undefined): About | null {
    if (report !== undefined) return isReport(project, dev, story, report) ? ofReport(report) : null;
    const sha = judgedMergeOf(cardOf, project, dev, story, macSide);
    return sha ? ofMerge(sha) : null;
  }

  async function record(project: Project, dev: string, story: number, about: About): Promise<ActionResponse> {
    const [status, type] = await Promise.all([fetchStatus(story), fetchType(story)]);
    if (status === null) return refused("status-unknown");
    if (status === ACCEPTED) return refused("already-ran");
    // Started is pending only for a Chore: without the type, refuse rather than guess.
    if (status === STARTED && type === null) return refused("status-unknown");
    if (!about.pending(status, type)) return refused("not-pending");
    const done = await runAccept(project.repo, dev, story);
    const where = `${project.product} · ${dev}'s #${story}`;
    if (!done.ok) {
      // Nothing changed in Tracker Boot, the track or the map. The PM session hears why, as for every failure; the phone
      // says the key is missing when it is (Heewon 2026-12-06, story comments).
      log(`❌ The panel Accept of ${where} failed: ${done.reason}`);
      tell(project, { key: `accept-failed:${story}:${now()}`, text: `❌ panel Accept of #${story} failed: ${done.reason}` });
      return refused(done.noKey ? "no-tracker-key" : "failed");
    }
    log(`✅ Accepted ${where} from the panel (${about.shown})`);
    tell(project, { key: `accepted:${story}:${about.key}`, text: `✅ accepted #${story} (panel)` });
    return { ok: true };
  }

  const tell = (project: Project, line: { key: string; text: string }) => tellPm(project.repo, line, now(), log);

  return {
    // report: the message id of a report-only Chore's report (#200039700); absent for a merge.
    async accept(product: string, dev: string, story: number, report?: string): Promise<ActionResponse> {
      const project = projectOf(product, dev);
      const macSide = project !== undefined && report === undefined && isMacSide(product, dev, story);
      const about = project ? aboutOf(project, dev, story, macSide, report) : null;
      if (!project || !about) return refused("not-pending");
      if (report === undefined && !macSide && !isOpened(product, dev, about.key)) return refused("not-opened");
      if (hasRecord(project.repo, story)) return refused("already-ran");
      const key = keyOf(product, dev, story);
      if (sending.has(key)) return refused("busy");
      sending.add(key);
      try {
        return await record(project, dev, story, about);
      } finally {
        sending.delete(key);
      }
    },
    reportOf: (product: string, dev: string, id: string): ReportOf => {
      const project = projectOf(product, dev);
      if (!project) return null;
      const current = currentStory(project.repo, dev);
      const recorded = reportStory(project.repo, id);
      if (recorded !== null) return recorded === current?.number ? { story: current.number, title: current.title, accepted: true } : "hidden";
      if (!current || cardOf(whereOf(project, dev), current.number).reportOnly !== true) return null;
      return { story: current.number, title: current.title };
    },
    // When this Dev's current story was accepted from the panel, by its record in the events file; null when it was not.
    acceptedAt: (product: string, dev: string, story: number): number | null => {
      const project = projectOf(product, dev);
      if (!project || currentStory(project.repo, dev)?.number !== story) return null;
      return recordedAt(project.repo, story);
    },
  };
}
