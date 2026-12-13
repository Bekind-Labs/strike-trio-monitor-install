// Builds the phone's track cards from the registered projects (#200039284). Track files are read on every
// phone poll (small local files — a new current story shows within one poll); Tracker Boot is asked at
// most once per story every STATUS_TTL_MS, the project's git (#200039379) once per Dev and story every
// TRACE_TTL_MS, GitHub (#200039384) once per pushed story every PR_TTL_MS and its CI (#200039303) once per
// story at PR open every CI_TTL_MS, all in the background, so a
// slow answer never holds up the cards.
import type { Track } from "../src/monitor/types.ts";
import { currentStory } from "../commands/lib/stage-watch.mjs";
import { createAnswerBook } from "./answer-book.ts";
import type { Project } from "./config.ts";
import type { ReadCommitAt, ReadTraceDetail, Trace, TraceDetail } from "./git-trace.ts";
import type { FetchLastComment, FetchLatestComment, FetchStatus, FetchType, LatestComment } from "./tracker-boot.ts";
import type { PrAnswer, PrState, ReadChangesRequested, ReadPr } from "./github-pr.ts";
import type { PreviewWait } from "./preview-wait.ts";
import type { AcceptanceWait } from "./acceptance-wait.ts";
import type { CiState, ReadCi } from "./github-ci.ts";
import type { ReadUnpushed } from "./unpushed-work.ts";
import { ACCEPTANCE_NOT_CONFIRMED, ACCEPTANCE_READY, STAGE_ACCEPTED, STAGE_ASSIGNED, STAGE_DEVELOPING, STAGE_MERGED, STAGE_PR_OPEN, STAGE_PUSHED, STAGE_READY_STOPPED, STAGE_UNKNOWN } from "../src/monitor/wire.ts";
import { assignedCard, ciCard, developingCard, feedbackAfter, prStartOf, sentForPush, startingBeforeAnswers } from "./stage-starts.ts";
import { slotOfPlace, themeOf } from "../src/monitor/dev-colors.ts";

export const STATUS_TTL_MS = 30_000;
// Local git only, a few ms: often enough that a push shows within seconds.
export const TRACE_TTL_MS = 10_000;
// A network ask like Tracker Boot's: a new PR shows within half a minute.
export const PR_TTL_MS = 30_000;
// The story's "about every 30 seconds": a CI that ends shows within half a minute.
export const CI_TTL_MS = 30_000;
// Network asks like the status and the PR (#200039665): feedback shows on the card within half a minute.
export const FEEDBACK_TTL_MS = 30_000;
const IDLE = "Idle";
// Tracker Boot has not answered (no key, no network, an error). Never "Assigned": a Dev who is developing
// would look not started.
const STATUS_UNKNOWN = STAGE_UNKNOWN;
// Only what Tracker Boot actually answered: Started is "Developing", not started yet is "Assigned", and any
// other status (Finished, Delivered, …) shows by its own name.
const STAGE_OF_STATUS: Record<string, string> = { Started: STAGE_DEVELOPING, Unstarted: STAGE_ASSIGNED, Unscheduled: STAGE_ASSIGNED };

// preview: the Dev's preview address, when the project sets one (#200039304); acceptance: the project's
// acceptance address, when it sets one (#200039305).
export type Where = { repo: string; dev: string; preview?: string; acceptance?: string };
// since: when the stage began (ms since epoch), for stages the phone shows with how long they have lasted.
// mergeSha: the merge an acceptance stage is about (#200039654) — the runner's link to acceptance names it.
// delivered / accepted: what Tracker Boot says of a merged story on acceptance (#200039656) — ACCEPT is offered on a
// Delivered one; an Accepted one was accepted in the PM session. A merged Chore still Started counts as delivered: Chores
// have no Delivered (#200039700).
// reportOnly: a Started Chore with nothing pushed (#200039700) — a spike or a Chore that may end with a report only, so
// the Dev's message stop on it is the report to accept. Only while the Dev's worktree holds nothing on no remote branch
// (#200039872): local commits or changes mean the Dev is still working on it, and a worktree that cannot be read is no.
// comment (#200039728): the PM's latest comment, when it was made after the merge — what REJECT? shows.
// readyStopped (#200039707): why the Dev's ready stopped on this story, in a few words — on a Ready stopped card only.
export type CardStage = { stage: string; since?: number; mergeSha?: string; delivered?: true; accepted?: true; reportOnly?: true; comment?: LatestComment; readyStopped?: string };
export type CardOf = (where: Where, storyId: number) => CardStage;

// The runner's own link to a project's acceptance (#200039654): /open-acceptance records which merge was opened, then
// sends the browser on (server.ts). Offered once acceptance serves the merge, or could not be confirmed to — never
// while it still serves the build before it.
const ACCEPTANCE_OPEN_STAGES = [ACCEPTANCE_READY, ACCEPTANCE_NOT_CONFIRMED];
// page: the scene the story's "PR해" opened its preview on (#200039691), for the Mac to resolve on acceptance.
const acceptanceLink = (product: string, dev: string, sha: string, page: string | null) =>
  `/open-acceptance/${encodeURIComponent(product)}/${encodeURIComponent(dev)}/${sha}${page === null ? "" : `?page=${encodeURIComponent(page)}`}`;

// No track file for this Dev yet: null, and the card shows Idle.
export { currentStory };

// Where a Dev of a project works: its repo, and the preview and acceptance addresses the config gives.
export const whereOf = ({ repo, previews, acceptance }: Project, dev: string): Where => ({ repo, dev, ...(previews?.[dev] ? { preview: previews[dev] } : {}), ...(acceptance ? { acceptance } : {}) });

// What the panel's Accept knows (#200039656): whether acceptance was opened for a merge through the runner's link
// (acceptance-opens.ts), when the panel's Accept of a story was recorded (panel-accept.ts), null when it was not, and
// whether the story's "PR해" had nothing to see on screen (mac-side.ts, #200039690), and what to check on the Mac then,
// and the page its "PR해" opened the preview on (story-pages.ts, #200039691).
export type PanelAccepts = {
  isOpened(product: string, dev: string, sha: string): boolean;
  acceptedAt(product: string, dev: string, story: number): number | null;
  isMacSide(product: string, dev: string, story: number): boolean;
  checkOf(product: string, dev: string, story: number): string | null;
  pageOf?(product: string, dev: string, story: number): string | null;
};
const noPanel: PanelAccepts = { isOpened: () => false, acceptedAt: () => null, isMacSide: () => false, checkOf: () => null };

// What Tracker Boot and the panel say of a story on acceptance, on its card only when true. Once accepted — by the
// panel's record or as Tracker Boot says — every place that shows the stage says Accepted (preview feedback on
// #200039656): counting from the record, or with no time when only Tracker Boot says so; no longer "opened".
function acceptOf({ product, dev }: { product: string; dev: string }, story: number, card: CardStage, link: boolean, panel: PanelAccepts) {
  const recorded = panel.acceptedAt(product, dev, story);
  if (recorded !== null || card.accepted) return { stage: STAGE_ACCEPTED, since: recorded ?? undefined, accept: { ...(card.delivered ? { delivered: true as const } : {}), accepted: true as const } };
  const opened = link && card.mergeSha !== undefined && panel.isOpened(product, dev, card.mergeSha);
  return { stage: card.stage, since: card.since, accept: { ...(card.delivered ? { delivered: true as const } : {}), ...(opened ? { acceptanceOpened: true as const } : {}), ...(card.delivered && card.comment ? { comment: card.comment } : {}) } };
}

export function readTracks(projects: Project[], cardOf: CardOf, panel: PanelAccepts = noPanel): Track[] {
  return projects.flatMap((project) =>
    project.devs.map((dev, place) => {
      const { product, repo, acceptance } = project;
      const story = currentStory(repo, dev);
      const where = whereOf(project, dev);
      const card: CardStage = story ? cardOf(where, story.number) : { stage: IDLE };
      const { mergeSha } = card;
      // #200039762: the project's theme (Sorbet when none is set) and the Dev's slot by its place (a third starts over).
      const color = slotOfPlace(place);
      const theme = themeOf(project.theme);
      // A Mac-side story (#200039690) is checked on the Mac: no link to the demo on acceptance, which has nothing of it.
      const macSide = story !== null && panel.isMacSide(product, dev, story.number);
      const check = macSide ? panel.checkOf(product, dev, story.number) : null;
      const page = story === null ? null : (panel.pageOf?.(product, dev, story.number) ?? null);
      const acceptanceUrl = acceptance && mergeSha && !macSide && ACCEPTANCE_OPEN_STAGES.includes(card.stage) ? acceptanceLink(product, dev, mergeSha, page) : undefined;
      const { stage, since, accept } = story ? acceptOf({ product, dev }, story.number, card, acceptanceUrl !== undefined, panel) : { stage: card.stage, since: card.since, accept: {} };
      return { product, dev, stage, ...(since === undefined ? {} : { since }), story, color, theme, ...(card.readyStopped ? { readyStopped: card.readyStopped } : {}), ...(acceptanceUrl ? { acceptanceUrl } : {}), ...accept, ...(macSide ? { macSide: true as const } : {}), ...(check ? { check } : {}) };
    }),
  );
}

// fetchLastComment: when the story's last Tracker Boot comment was made (preview feedback); readChangesRequested:
// when the Dev's open PR last got a review asking for changes (decline). Both NO_FEEDBACK when there is none, null
// when it cannot be read (#200039665).
// fetchType: the story's type (#200039700), for Chores, which go Started → Accepted.
// fetchLatestComment and readCommitAt (#200039728): the PM's latest comment and the merge's time, for REJECT?.
// readUnpushed (#200039872): whether the Dev's worktree holds work on no remote branch, for a report-only Chore.
type StageBookOptions = { fetchStatus: FetchStatus; fetchType?: FetchType; readTrace: ReadTraceDetail; readUnpushed?: ReadUnpushed; readPr?: ReadPr; readCi?: ReadCi; previewWait?: PreviewWait; acceptanceWait?: AcceptanceWait; fetchLastComment?: FetchLastComment; readChangesRequested?: ReadChangesRequested; readyAt?: ReadyAt; readyStopped?: ReadyStopped; prItSentAt?: PrItSentAt; fetchLatestComment?: FetchLatestComment; readCommitAt?: ReadCommitAt; now: () => number };
// When the panel last sent "PR해" to the Dev (ms since epoch), or null when it never did (#200039764).
export type PrItSentAt = (where: Where) => number | null;
// When the Dev's ready ran for its current story (ms since epoch), or null when the runner cannot tell (#200039665).
export type ReadyAt = (where: Where) => number | null;
// Why the Dev's ready stopped on the story, in a few words, or null when it did not (#200039707).
export type ReadyStopped = (where: Where, storyId: number) => string | null;

const STAGE_OF_TRACE: Record<Trace, string | null> = { merged: STAGE_MERGED, pushed: STAGE_PUSHED, none: null };
// Asked only once git shows a push (#200039384): a card with no push never waits on GitHub.
const STAGE_OF_PR: Record<PrState, string> = { open: STAGE_PR_OPEN, none: STAGE_PUSHED, unreadable: STATUS_UNKNOWN };
// Without a PR reader no PR is ever open: the card stops at Pushed.
const noPr: ReadPr = async () => ({ state: "none" });

// The card follows the furthest trace (#200039379, #200039384): Tracker Boot alone decides Assigned (not
// started — an old push left on the Dev branch does not count), then git's Merged, GitHub's PR open, git's
// Pushed, then Tracker Boot's own stage. Chores have no Finished, so without git a pushed chore would show
// "Developing" until it is accepted. pr is null until GitHub first answers: the card shows Pushed meanwhile.
function stageFrom(status: string | null, trace: Trace | null, pr: PrState | null): string {
  const tracked = status === null ? null : (STAGE_OF_STATUS[status] ?? status);
  if (tracked === STAGE_ASSIGNED) return tracked;
  if (trace === null) return STATUS_UNKNOWN;
  if (trace === "pushed" && pr !== null) return STAGE_OF_PR[pr];
  return STAGE_OF_TRACE[trace] ?? tracked ?? STATUS_UNKNOWN;
}

// pushedShaOf: the commit the Dev pushed for the story, from the same git trace as the card — null until git
// shows a push, and once merged (#200039563).
// statusOf: what Tracker Boot last said of the story, without waiting, or null until it answers (#200039872).
export type StageBook = { cardOf: CardOf; stageOf(where: Where, storyId: number): string; pushedShaOf(where: Where, storyId: number): string | null; statusOf(storyId: number): string | null };

// The preview stages (#200039304) stand in for "Pushed" until a PR opens: the pushed commit is on its way to
// the Dev's preview, then on it. Without a preview address, or while GitHub cannot be read, nothing changes.
const showsPreview = (stage: string) => stage === STAGE_OF_TRACE.pushed;
// The acceptance stages (#200039305) stand in for "Merged" until the story is accepted (the track's current
// story is cleared then, and the card goes Idle). Without an acceptance address nothing changes.
const showsAcceptance = (stage: string) => stage === STAGE_OF_TRACE.merged;

// The CI stages (#200039303) stand in for "PR open" once GitHub answers about the PR's CI. Until then, or while
// it cannot be read, the card stays at "PR open".
const showsCi = (stage: string) => stage === STAGE_OF_PR.open;
// A type changes rarely: asked again only every few minutes.
export const TYPE_TTL_MS = 5 * 60_000;
const CHORE = "Chore";
// Waiting on Accept (#200039656): Delivered, or a Chore still Started once merged (#200039700).
export const awaitsAccept = (status: string | null, type: string | null) => status === "Delivered" || (status === "Started" && type === CHORE);
const trackedOf = (status: string | null, type: string | null) => (awaitsAccept(status, type) ? { delivered: true as const } : status === "Accepted" ? { accepted: true as const } : {});

// A commit's time never changes: asked again only rarely, in case git could not tell the first time.
const COMMIT_TTL_MS = 10 * 60_000;

export { START_FAILED_AFTER_MS } from "./stage-starts.ts";

export function createStageBook({ fetchStatus, fetchType, readTrace, readUnpushed, readPr = noPr, readCi, previewWait, acceptanceWait, fetchLastComment, readChangesRequested, readyAt = () => null, readyStopped = () => null, prItSentAt = () => null, fetchLatestComment, readCommitAt, now }: StageBookOptions): StageBook {
  const statuses = createAnswerBook<string>({ ttlMs: STATUS_TTL_MS, now });
  const types = createAnswerBook<string>({ ttlMs: TYPE_TTL_MS, now });
  const traces = createAnswerBook<TraceDetail>({ ttlMs: TRACE_TTL_MS, now });
  const prs = createAnswerBook<PrAnswer>({ ttlMs: PR_TTL_MS, now });
  const cis = createAnswerBook<CiState>({ ttlMs: CI_TTL_MS, now });
  const comments = createAnswerBook<number>({ ttlMs: FEEDBACK_TTL_MS, now });
  const declines = createAnswerBook<number>({ ttlMs: FEEDBACK_TTL_MS, now });
  const latest = createAnswerBook<LatestComment>({ ttlMs: FEEDBACK_TTL_MS, now });
  const commits = createAnswerBook<number>({ ttlMs: COMMIT_TTL_MS, now });
  const statusOf = (storyId: number) => statuses.answerOf(String(storyId), () => fetchStatus(storyId));
  const worktrees = createAnswerBook<boolean>({ ttlMs: TRACE_TTL_MS, now });
  // Report-only (#200039700, #200039872): nothing pushed, and the Dev's worktree read and found holding nothing unpushed.
  const reportOnlyOf = (repo: string, dev: string, trace: Trace | null, type: string | null) => {
    if (trace !== "none" || type !== CHORE || !readUnpushed) return {};
    return worktrees.answerOf(JSON.stringify([repo, dev]), () => readUnpushed(repo, dev)) === false ? { reportOnly: true as const } : {};
  };
  // The PM's latest comment, only when it was made after the merge (#200039728) — asked only while the story waits on
  // Accept. Nothing when either cannot be read: REJECT? then leaves the line out, and ready-guard reads for itself.
  const commentAfter = (repo: string, storyId: number, sha: string) => {
    if (!fetchLatestComment || !readCommitAt) return {};
    const comment = latest.answerOf(String(storyId), () => fetchLatestComment(storyId));
    const mergedAt = commits.answerOf(JSON.stringify([repo, sha]), () => readCommitAt(repo, sha));
    return comment !== null && mergedAt !== null && comment.at > mergedAt ? { comment } : {};
  };
  const keyOf = (repo: string, dev: string, storyId: number) => JSON.stringify([repo, dev, storyId]);
  const traceOf = (repo: string, dev: string, storyId: number) => traces.answerOf(keyOf(repo, dev, storyId), () => readTrace(repo, dev, storyId));
  // Asked only once git shows a push, and GitHub's declines only while the PR is open.
  const feedbackSince = ({ repo, dev }: Where, storyId: number, pushedAt: number | null | undefined, pr: PrState | null) => {
    const commentAt = fetchLastComment ? comments.answerOf(String(storyId), () => fetchLastComment(storyId)) : null;
    const declineAt = pr === "open" && readChangesRequested ? declines.answerOf(keyOf(repo, dev, storyId), () => readChangesRequested(repo, dev)) : null;
    return feedbackAfter(pushedAt, commentAt, declineAt);
  };
  // A ready that stopped on the story (#200039707) wins over any stage — ready stops on a finished story too — with no
  // time, so no clock runs; what Tracker Boot says of acceptance stays on the card.
  const cardOf: CardOf = (where, storyId) => {
    const card = stageCardOf(where, storyId);
    const stopped = readyStopped(where, storyId);
    if (stopped === null) return card;
    const kept: CardStage = { ...card, stage: STAGE_READY_STOPPED, readyStopped: stopped };
    delete kept.since;
    return kept;
  };
  const stageCardOf: CardOf = (where, storyId) => {
    const { repo, dev, preview, acceptance } = where;
    const key = keyOf(repo, dev, storyId);
    const status = statusOf(storyId);
    const type = fetchType ? types.answerOf(String(storyId), () => fetchType(storyId)) : null;
    const detail = traceOf(repo, dev, storyId);
    const trace = detail?.trace ?? null;
    const prAnswer = trace === "pushed" ? prs.answerOf(key, () => readPr(repo, dev)) : null;
    const pr = prAnswer?.state ?? null;
    const sentAt = trace === "pushed" ? sentForPush(prItSentAt(where), detail?.at) : null;
    // The panel sent "PR해": the PR stage shows at once, before GitHub has a PR to show (#200039764).
    const traced = stageFrom(status, trace, pr);
    const stage = sentAt !== null && traced === STAGE_PUSHED ? STAGE_PR_OPEN : traced;
    const feedbackAt = trace === "pushed" ? feedbackSince(where, storyId, detail?.at, pr) : null;
    if (feedbackAt !== null) return developingCard(feedbackAt);
    if (stage === STAGE_DEVELOPING) return { ...developingCard(readyAt(where)), ...reportOnlyOf(repo, dev, trace, type) };
    if (stage === STAGE_ASSIGNED) return assignedCard(readyAt(where), now());
    if (stage === STATUS_UNKNOWN && (status === null || trace === null)) return startingBeforeAnswers(readyAt(where), now());
    if (showsPreview(stage) && preview && previewWait && detail?.sha) return previewWait.stageOf(preview, detail.sha);
    const prStart = prStartOf(sentAt, prAnswer?.openedAt, detail?.at);
    if (showsCi(stage)) return ciCard(readCi ? cis.answerOf(key, () => readCi(repo, dev)) : null, prStart);
    if (showsAcceptance(stage) && acceptance && acceptanceWait && detail?.sha) {
      const tracked = trackedOf(status, type);
      return { ...acceptanceWait.stageOf({ acceptance, repo, dev }, detail.sha), mergeSha: detail.sha, ...tracked, ...("delivered" in tracked ? commentAfter(repo, storyId, detail.sha) : {}) };
    }
    return { stage };
  };
  const pushedShaOf = ({ repo, dev }: Where, storyId: number) => {
    const detail = traceOf(repo, dev, storyId);
    return detail?.trace === "pushed" ? (detail.sha ?? null) : null;
  };
  return { cardOf, stageOf: (where, storyId) => cardOf(where, storyId).stage, pushedShaOf, statusOf };
}
