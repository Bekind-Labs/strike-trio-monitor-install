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
// Accept is keyed accepted:<story>:<message id> instead — only while the Dev's worktree holds nothing on no remote
// branch, read again as the Accept is sent (#200039872).
// The message is the report only when it is the final one (#200040106): its first line begins
// "🚀 <dev> — #<the Dev's current story>" — "push 완료" for a spike that pushed spike/<story>, "보고 완료" for one that
// pushed nothing; the words after the story are not read. A Dev that stopped to ask, or a message the runner cannot
// read, is a stop to answer, and an Accept sent for it is refused.
// The record counts only while Tracker Boot says Accepted or cannot be read (#200039872): an Accept undone in the
// tracker no longer shows, and its line stays in the events file as it is.
import { panelRecords, tellPm } from "./panel-events.ts";
import { ACCEPTANCE_DEPLOY, ACCEPTANCE_NOT_CONFIRMED, ACCEPTANCE_READY, type ActionResponse } from "../src/monitor/wire.ts";
import type { StopReport } from "../src/monitor/types.ts";
import type { Project } from "./config.ts";
import { awaitsAccept, currentStory, whereOf, type CardOf } from "./tracks.ts";
import type { FetchStatus, FetchType } from "./tracker-boot.ts";
import type { RunAcceptHelper } from "./accept-helper.ts";
import type { ReadUnpushed } from "./unpushed-work.ts";

// isOpened: whether acceptance was opened for this Dev's merge through the runner's link (acceptance-opens.ts).
// isMacSide: whether the story's "PR해" had nothing to see on screen (mac-side.ts, #200039690) — it is checked on the
// Mac, so its Accept needs no acceptance opened, nor acceptance serving the merge.
// askedOf: the Dev's message stop now — its id and what it said (asked-stop.mjs, #200039689) — or null; a report-only
// Accept names its id, and its first line says whether it is the final report (#200040106).
// readUnpushed: whether the Dev's worktree holds work on no remote branch (unpushed-work.ts, #200039872).
// statusNow: what Tracker Boot last said of the story, without waiting (the track cards' answer), or null when it
// cannot tell (#200039872).
export type PanelAcceptOptions = {
  projects: () => Project[];
  cardOf: CardOf;
  fetchStatus: FetchStatus;
  fetchType: FetchType;
  askedOf: (product: string, dev: string) => AskedStop | null;
  readUnpushed: ReadUnpushed;
  statusNow?: (story: number) => string | null;
  isOpened: (product: string, dev: string, sha: string) => boolean;
  isMacSide: (product: string, dev: string, story: number) => boolean;
  now: () => number;
  log: (line: string) => void;
  runAccept: RunAcceptHelper;
};

export type AskedStop = { id: string; message: string };

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The final report's own first line (#200040106): the Dev and its current story, then anything — or nothing.
export function isFinalReport(message: string, dev: string, story: number): boolean {
  const first = message.split("\n", 1)[0];
  return new RegExp(`^[ \\t]*🚀[ \\t]*${escaped(dev)}[ \\t]+[—–-][ \\t]+#${story}(?!\\d)`).test(first);
}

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
// A record this young counts whatever Tracker Boot last said (#200039872): that answer may be from before the Accept.
export const RECORD_FRESH_MS = 60_000;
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
type About = { key: string; shown: string; report: boolean; pending: (status: string, type: string | null) => boolean };
const ofMerge = (sha: string): About => ({ key: sha, shown: sha.slice(0, 7), report: false, pending: awaitsAccept });
const ofReport = (id: string): About => ({ key: id, shown: `report ${id}`, report: true, pending: (status, type) => status === STARTED && type === "Chore" });

export function createPanelAccept({ projects, cardOf, fetchStatus, fetchType, askedOf, readUnpushed, statusNow = () => null, isOpened, isMacSide, now, log, runAccept }: PanelAcceptOptions) {
  const keyOf = (product: string, dev: string, story: number) => JSON.stringify([product, dev, story]);
  const sending = new Set<string>();
  const projectOf = (product: string, dev: string) => projects().find((p) => p.product === product && p.devs.includes(dev));


  // The Dev's message stop now is this one, and it is the final report on this story (#200040106).
  const isFinalReportNow = (project: Project, dev: string, story: number, id: string) => {
    const asked = askedOf(project.product, dev);
    return asked?.id === id && isFinalReport(asked.message, dev, story);
  };
  // A report-only Chore: the Dev's current story, nothing pushed, and the report is the Dev's message stop now.
  const isReport = (project: Project, dev: string, story: number, id: string) =>
    currentStory(project.repo, dev)?.number === story && cardOf(whereOf(project, dev), story).reportOnly === true && isFinalReportNow(project, dev, story, id);

  // What an Accept is about, or null when there is nothing of this Dev's to accept.
  function aboutOf(project: Project, dev: string, story: number, macSide: boolean, report: string | undefined): About | null {
    if (report !== undefined) return isReport(project, dev, story, report) ? ofReport(report) : null;
    const sha = judgedMergeOf(cardOf, project, dev, story, macSide);
    return sha ? ofMerge(sha) : null;
  }

  async function record(project: Project, dev: string, story: number, about: About): Promise<ActionResponse> {
    const [status, type, unpushed] = await Promise.all([fetchStatus(story), fetchType(story), about.report ? readUnpushed(project.repo, dev) : false]);
    // A report-only Chore whose Dev now holds local work, or whose worktree cannot be read, is still being worked on.
    if (unpushed !== false) return refused("not-pending");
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
      if (!current || !isReport(project, dev, current.number, id)) return null;
      return { story: current.number, title: current.title };
    },
    // When this Dev's current story was accepted from the panel, by its record in the events file; null when it was not,
    // or when Tracker Boot now says anything but Accepted (#200039872).
    acceptedAt: (product: string, dev: string, story: number): number | null => {
      const project = projectOf(product, dev);
      if (!project || currentStory(project.repo, dev)?.number !== story) return null;
      const recorded = recordedAt(project.repo, story);
      if (recorded === null || now() - recorded < RECORD_FRESH_MS) return recorded;
      const status = statusNow(story);
      return status === null || status === ACCEPTED ? recorded : null;
    },
  };
}
