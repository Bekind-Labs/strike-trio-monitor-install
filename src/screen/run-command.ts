// What the phone says around a button press (#200039291). Kept apart from the panel so the words live in one place.
import type { HeldSentence, LastRun, NextAction, PermissionDecision, Review, Stop } from "../monitor/types";
import type { ActionError } from "../monitor/wire";
import { type Runnable, runnableOf } from "./runnable";
import { waitedText } from "./waited";

// The review a decline would submit (#200039292); null for any other action, or when the Mac has no body.
export const reviewOf = (action: NextAction): Review | null => (runnableOf(action) === "decline" && action.kind === "command" ? (action.review ?? null) : null);
export const isDecline = (action: NextAction): boolean => runnableOf(action) === "decline";
export const isMerge = (action: NextAction): boolean => runnableOf(action) === "approve-and-merge";
export const isReady = (action: NextAction): boolean => runnableOf(action) === "ready";
// The PR button (Strike Trio 2.2.0): runs on one press, as the "PR해" sentence it replaced was sent.
export const isPrButton = (action: NextAction): boolean => runnableOf(action) === "pr";
// Goes on one press, with no confirmation: a sentence, a reply, and the PR button.
export const isOnePress = (action: NextAction): boolean => isTyped(action) || isPrButton(action);
// What the PR button reads, on the R1 and the Flip: the sentence it replaced.
export const PR_BUTTON_LABEL = "PR해";

// The PR action with a preview — the PR button, or "PR해" before 2.2.0 — waits until I opened it (#200039563);
// previewOpened says whether I did for this push. The runner gives a preview to the PR action only.
const waitsForPreview = (action: NextAction, previewOpened: boolean) => action.preview !== undefined && !previewOpened;

// Typed into the Dev's input box: a fixed sentence (#200039290) or the PM session's reply to a question (#200039301).
export const isTyped = (action: NextAction): action is NextAction & ({ kind: "say" } | { kind: "answer" }) => action.kind === "say" || action.kind === "answer";

// A sentence or a reply can be sent whatever its Dev is doing (#200039724): the Mac holds it until the Dev is at the
// input prompt. A decline can run only when the Mac has a review body to show.
export function canRun(action: NextAction, previewOpened = false): boolean {
  if (waitsForPreview(action, previewOpened)) return false;
  if (isTyped(action)) return true;
  if (isDecline(action)) return reviewOf(action) !== null;
  return runnableOf(action) !== null;
}

// Why a button is locked; null when it is not.
export function lockText(action: NextAction, previewOpened = false): string | null {
  if (waitsForPreview(action, previewOpened)) return "Open the preview first";
  if (isDecline(action) && reviewOf(action) === null) return "No review body on the Mac";
  return null;
}

// A sentence the Mac holds for this action (#200039724), said in place of its button. Text in the Dev's input box is
// said apart from a working Dev or a dialog (#200039548): only the PM can clear it.
export const queuedText = (action: NextAction): string =>
  isTyped(action) && action.inputNotEmpty ? `Queued — sends when ${action.dev}'s input box is empty` : `Queued — sends when ${action.dev} is at the prompt`;

const prOf = (action: NextAction) => (action.pr === null ? "the open PR" : `PR #${action.pr}`);
export const declineButtonLabel = (action: NextAction) => `Review and decline ${prOf(action)}`;
export const declineTitle = (action: NextAction) => `Request changes on ${prOf(action)}?`;
export const declineTarget = (action: NextAction) => [prOf(action), action.product, action.dev].join(" · ");

// What the confirmation asks and warns: ready is hard to undo, so the PM sees what will happen. A decline shows its
// review (ConfirmDecline); a merge drains instead (#200039655).
const CONFIRM: Record<Exclude<Runnable, "decline" | "approve-and-merge" | "pr">, { title: (action: NextAction) => string; note: (action: NextAction) => string }> = {
  ready: {
    title: (action) => (action.story === null ? `Start ${action.dev}?` : `Start ${action.dev} on #${action.story}?`),
    note: (action) => `Resets ${action.dev}'s worktree to the latest main, then opens ${action.dev}'s Dev session in Terminal.`,
  },
};

const confirmOf = (action: NextAction) => {
  const runnable = runnableOf(action);
  if (runnable !== "ready") throw new Error(`Not confirmed by a dialog: ${action.id}`);
  return CONFIRM[runnable];
};

export const confirmTitle = (action: NextAction): string => confirmOf(action).title(action);

export const confirmNote = (action: NextAction): string => confirmOf(action).note(action);

// Drain to merge (#200039655), the same words on the R1 and the Flip. A merge is offered only after the PM session's
// review passed, and the Dev reports CI green before that review (track "PR을 연 뒤").
export const MERGE_WORDS = {
  question: "MERGE?",
  checks: "✓ Review passed · CI green",
  what: "Approve → merge into main → deploy to acceptance.",
  done: "MERGED",
};
export const mergeLabel = (action: NextAction): string => (action.pr === null ? action.dev : `${action.dev} · PR #${action.pr}`);

// What a drain card says (#200039655), so a merge and an Accept (#200039656) share the same card: whose it is, the
// question, what it does, what was checked, the held button's words, and the word that plays once it is done.
// detail: a line under checks, on its own so a long one wraps (what to check on the Mac, #200039690).
// A Reject (#200039728) says no what, and its checks only with a comment: comment is the start of the PM's comment,
// in quotes and clamped to two lines, and after the line under it (who starts again with it).
export type DrainWords = { who: string; question: string; what?: string; checks?: string; detail?: string; comment?: string; after?: string; hold: string; done: string };
export const mergeWords = (action: NextAction): DrainWords => ({ who: mergeLabel(action), ...MERGE_WORDS, hold: "Hold to merge" });

export const targetOf = (action: Pick<NextAction, "product" | "dev" | "story">): string => [action.product, action.dev, ...(action.story === null ? [] : [`#${action.story}`])].join(" · ");

export const RUNNING_TEXT = "Running on the Mac — output is in Terminal";
// After READY, until the Dev is Developing (#200039685): a plain line with a progress mark, nothing to press.
export const STARTING_TEXT = "Running on the Mac…";

export function doneText(action: NextAction): string {
  if (isTyped(action)) return `Sent to ${action.dev}'s session`;
  if (isDecline(action)) return `Review submitted — telling ${action.dev} to apply it`;
  if (isReady(action)) return STARTING_TEXT;
  return RUNNING_TEXT;
}

// Why a decline was not submitted (#200039292): each says nothing went to the Dev.
const DECLINE_REFUSAL: Partial<Record<ActionError, (action: NextAction) => string>> = {
  failed: (action) => `The review was not submitted. Nothing was sent to ${action.dev}. Try again.`,
  "review-changed": () => "The review changed on the Mac. Nothing was submitted — check it and try again.",
  "pr-changed": (action) => `${action.dev}'s open PR is not #${action.pr} any more. Nothing was submitted.`,
};

// not-at-prompt and not-taken name the Dev, so they are said below rather than here.
const REFUSAL_TEXT: Record<Exclude<ActionError, "not-at-prompt" | "not-taken">, string> = {
  failed: "Could not open it on the Mac. Try again.",
  busy: "The Mac is opening another command. Try again in a moment.",
  "already-ran": "Already run on the Mac.",
  "not-pending": "No longer pending on the Mac.",
  "not-allowed": "The Mac refused this command.",
  unreachable: "Could not reach the Mac. Try again.",
  "not-paired": "Not paired with the Mac.",
  "bad-request": "The Mac could not run this.",
  "not-supported-yet": "The Mac could not run this.",
  "review-changed": "The Mac could not run this.",
  "pr-changed": "The Mac could not run this.",
  "answered-at-mac": "Already answered at the Mac.",
  "not-waiting": "The Mac could not run this.",
  "not-opened": "Open acceptance first.",
  "status-unknown": "Could not read the story's status. Try again.",
  "no-tracker-key": "No Tracker Boot key on the Mac.",
  // A remote panel's merge, Accept or Reject, refused by its PIN lock (#200040231). Until the panel takes the PIN
  // (#200040242), a locked panel is unlocked on the Mac.
  locked: "Locked off the cable. Unlock this panel on the Mac's setup page.",
  "wrong-pin": "Wrong PIN.",
  "pin-blocked": "Wrong PIN 5 times. Reset this panel on the Mac's setup page.",
  "no-pin": "Set a PIN on the Mac's setup page first.",
};

// A ready the Mac could not open says the start failed (#200039685).
const READY_REFUSAL: Partial<Record<ActionError, (action: NextAction) => string>> = {
  failed: (action) => `Could not start ${action.dev} on the Mac. Try again.`,
};

// Typed into the Dev's terminal, but its session took no prompt (#200039688): a dialog took the keys. The same
// button sends the same sentence again.
const notTakenText = (action: NextAction) => (isTyped(action) ? `“${action.kind === "say" ? action.say : action.answer}” did not reach ${action.dev}. Send it again.` : "The Mac could not run this.");

export function refusalText(error: ActionError, action: NextAction): string {
  const own = isDecline(action) ? DECLINE_REFUSAL[error] : isReady(action) ? READY_REFUSAL[error] : undefined;
  if (own) return own(action);
  if (error === "not-taken") return notTakenText(action);
  return error === "not-at-prompt" ? `${action.dev} is not at the input prompt on the Mac. Try again when it is.` : REFUSAL_TEXT[error];
}

// A sentence the Mac holds until its Dev is at the input prompt (#200039292).
export const heldText = ({ product, dev, say }: HeldSentence): string => `Waiting to send “${say}” to ${product} · ${dev} — when ${dev} is at the input prompt`;

const clock = (at: number) => {
  const time = new Date(at);
  return `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
};

// What the Mac last ran stands until a newer action is set: by then the PM has moved on. Nothing says it ran — the
// buzz and the card's change answer a press (#200039681) — but a warning may hang off it (startedNotHeardText).
export const lastRunStands = (lastRun: LastRun | undefined, pending: NextAction[]): lastRun is LastRun =>
  lastRun !== undefined && !pending.some((action) => action.createdAt > lastRun.at);

// Answering a permission prompt from the phone (#200039300). There is no "always allow".
export const DECISION_LABEL: Record<PermissionDecision, string> = { allow: "Allow once", deny: "Deny" };

export function answeredText(stop: Stop, decision: PermissionDecision, at: number): string {
  const what = `for ${stop.product} · ${stop.dev} at ${clock(at)}`;
  return decision === "allow" ? `Allowed once ${what}` : `Denied ${what} — ${stop.dev} was told it was denied from the phone`;
}

// An option picked in a Dev's question from the phone (#200039396).
export const pickedText = (stop: Stop, label: string, at: number): string => `Answered “${label}” for ${stop.product} · ${stop.dev} at ${clock(at)}`;

// No or Esc in the Dev's terminal (#200039302).
export const answeredAtMacText = ({ product, dev, at }: { product: string; dev: string; at: number }): string => `Answered at the Mac for ${product} · ${dev} at ${clock(at)}`;

const ANSWER_REFUSAL: Partial<Record<ActionError, (stop: Stop) => string>> = {
  "answered-at-mac": (stop) => `${stop.dev}'s ${stop.kind === "question" ? "question" : "prompt"} was already answered at the Mac — nothing was sent from the phone`,
  "not-waiting": (stop) => `The phone can no longer answer this — answer it in ${stop.dev}'s terminal`,
  "already-ran": () => "Already answered from the phone.",
  "not-allowed": (stop) => `The Mac refused this answer — answer it in ${stop.dev}'s terminal`,
};

export function answerRefusalText(error: ActionError, stop: Stop): string {
  const text = ANSWER_REFUSAL[error];
  return text ? text(stop) : error === "not-at-prompt" || error === "not-taken" ? "The Mac could not run this." : REFUSAL_TEXT[error];
}

// Accept from the panel (#200039656): the same drain card as a merge, about the story on acceptance.
// A Mac-side story (#200039690) was not opened on acceptance: it is checked on the Mac — what to, when the PM session said.
// A report-only Chore's report (#200039700) says what the Dev said; the stylesheet clamps it to the card's room.
type AcceptAbout = { dev: string; story: number; title: string; macSide?: true; check?: string; report?: { message: string } };
const checksOf = ({ dev, macSide, report }: AcceptAbout) => (report ? `${dev} says:` : macSide ? "Check on the Mac" : "✓ Opened on acceptance");
const detailOf = ({ macSide, check, report }: AcceptAbout) => (report ? report.message : macSide ? check : undefined);

export function acceptWords(about: AcceptAbout): DrainWords {
  const detail = detailOf(about);
  return {
    who: `${about.dev} · #${about.story}`,
    question: "ACCEPT?",
    what: about.title,
    checks: checksOf(about),
    ...(detail ? { detail } : {}),
    hold: "Hold to accept",
    done: "ACCEPTED",
  };
}

// Why the Mac did not finish the Accept (#200039656, #200039715): each leaves the story Delivered. failed: the Accept
// helper stopped, and the PM session hears why; no-tracker-key: it changed nothing, as the Mac has no key.
const ACCEPT_REFUSAL: Partial<Record<ActionError, string>> = {
  "not-opened": "Open acceptance first.",
  "not-pending": "No longer waiting for Accept on the Mac.",
  "already-ran": "Already accepted.",
  failed: "Accept failed on the Mac. The PM session is told.",
  "no-tracker-key": "No Tracker Boot key on the Mac. Nothing was accepted.",
  busy: "The Mac is still accepting it. Try again in a moment.",
};

export const acceptRefusalText = (error: ActionError): string => ACCEPT_REFUSAL[error] ?? (error === "not-at-prompt" || error === "not-taken" ? "The Mac could not run this." : REFUSAL_TEXT[error]);

// Choosing between Accept and Reject (#200039728, FlipChoose and FlipChooseMac): a tap chooses, the drain signs. The
// story, or what to check on the Mac, and whether acceptance was opened.
export const CHOOSE_QUESTION = "Accept or reject?";
export const CHOOSE_HINT = "Tap one — you confirm on the next screen";
export function chooseWords(about: AcceptAbout): { who: string; what: string; checks: string } {
  const { dev, story, title, macSide, check } = about;
  return {
    who: `${dev} · #${story}`,
    what: macSide ? (check ? `Check on the Mac: ${check}` : "Check on the Mac") : title,
    checks: macSide ? "No link — this one is checked on the Mac" : "✓ Opened on acceptance",
  };
}

// REJECT? (#200039728, FlipRejectReady and R1RejectReady): the start of the PM's comment made after the merge — the
// reason the Dev starts again with — or, with none, no comment line at all (ready-guard stops it then). The Flip says
// how long ago and "with this comment"; the R1 has room for neither the label nor the long ending.
export type RejectAbout = { dev: string; story: number; comment?: { at: number; text: string } };
export type RejectPlace = "flip" | "r1";

export function rejectWords({ dev, story, comment }: RejectAbout, now: number, place: RejectPlace): DrainWords {
  const said = comment
    ? {
        ...(place === "flip" ? { checks: `PM’s comment · ${agoText(comment.at, now)}` } : {}),
        comment: `“${comment.text}”`,
        after: place === "flip" ? `${dev} starts again with this comment` : `${dev} starts again with it`,
      }
    : {};
  return { who: place === "flip" ? `${dev} · #${story}` : dev, question: "REJECT?", ...said, hold: "Hold to reject", done: "REJECTED" };
}

const agoText = (at: number, now: number) => {
  const waited = waitedText(at, now);
  return waited === "just now" ? waited : `${waited} ago`;
};

// Who REJECTED is for (#200039728, FlipRejectDone): the Dev, who starts again.
export const rejectedWho = (dev: string) => `${dev} · starts again`;
export const rejectedText = ({ dev, story }: { dev: string; story: number }) => `Rejected ${dev} · #${story} — ${dev} starts again`;

// Why the Mac did not reject it (#200039728): each leaves the story Delivered.
const REJECT_REFUSAL: Partial<Record<ActionError, string>> = {
  "not-opened": "Open acceptance first.",
  "not-pending": "No longer waiting for Accept on the Mac.",
  "already-ran": "Already judged on the Mac.",
  failed: "Reject failed on the Mac. The PM session is told.",
  "no-tracker-key": "No Tracker Boot key on the Mac. Nothing was rejected.",
  busy: "The Mac is still rejecting it. Try again in a moment.",
};

export const rejectRefusalText = (error: ActionError): string => REJECT_REFUSAL[error] ?? acceptRefusalText(error);
