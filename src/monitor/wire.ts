// The phone ↔ runner message format (#200039282). Both sides import this file, so the transport
// (USB today, a cloud relay later) can change without either side learning a new shape.
import type { MonitorState, PermissionDecision } from "./types";

export const WIRE_VERSION = 1;

// The header that carries the pairing token on every /api request. Never a cookie: a cookie would ride
// along on requests other pages make to localhost.
export const TOKEN_HEADER = "authorization";
export const bearer = (token: string) => `Bearer ${token}`;

// The stages of a track card the runner reads from Tracker Boot, git and GitHub (#200039284, #200039379,
// #200039384). Here, not in the runner, so the phone can place them on the stage bar (#200039542) by the same names.
export const STAGE_ASSIGNED = "Assigned";
// From the Dev's ready until its session marks the story Started (#200039673), counted from the ready: Developing
// keeps that start, so the two read as one span. Start failed: ready ran but the Dev never began in time.
export const STAGE_STARTING = "Starting";
export const STAGE_START_FAILED = "Start failed";
// ready stopped before the Dev began, and said why (#200039707): no clock runs; the reason rides on the track.
export const STAGE_READY_STOPPED = "Ready stopped";
export const STAGE_DEVELOPING = "Developing";
export const STAGE_PUSHED = "Pushed";
export const STAGE_PR_OPEN = "PR open";
export const STAGE_MERGED = "Merged";
// Accepted from the panel's record or as Tracker Boot says (#200039656): it stands in for the acceptance stages.
export const STAGE_ACCEPTED = "Accepted";
// Tracker Boot has not answered (no key, no network, an error).
export const STAGE_UNKNOWN = "Status unknown";

// The preview stages of a track card (#200039304): the runner sets them, the phone plays "wait ended" on ready.
export const PREVIEW_DEPLOY = "Preview deploy";
export const PREVIEW_READY = "Preview ready";
export const PREVIEW_NOT_CONFIRMED = "Preview not confirmed";
// The acceptance stages after a merge (#200039305): they stand in for "Merged" until the story is accepted.
export const ACCEPTANCE_DEPLOY = "Acceptance deploy";
export const ACCEPTANCE_READY = "Ready to accept";
export const ACCEPTANCE_NOT_CONFIRMED = "Acceptance not confirmed";
// The CI stages of an open PR (#200039303): they stand in for "PR open" while the runner can read the CI.
// The phone plays "wait ended" when CI passes or fails.
export const CI_RUNNING = "CI running";
export const CI_PASSED = "CI passed";
export const CI_FAILED = "CI failed";

// GET /api/state → what the phone shows, plus which build the runner is.
export type StateMessage = {
  v: typeof WIRE_VERSION;
  runner: { commit: string };
  state: MonitorState;
};

// POST /api/actions → a button press on the phone (#200039291). The phone sends only the id of a next
// action that is pending now — never a command name or a sentence — so a leaked token can run nothing
// but what a PM session set (#200039267).
// A decline (#200039292) also sends the sha256 of the review body the phone showed, so the Mac submits only that body.
export type ActionRequest = { v: typeof WIRE_VERSION; id: string; reviewSha?: string };

// How long the Mac lets decline run (gh submitting the review) before it gives up. The phone waits a little
// longer than this for a decline press, so it hears the Mac's own answer rather than guessing "unreachable".
export const DECLINE_WAIT_MS = 120_000;
const DECLINE_ANSWER_MARGIN_MS = 10_000;
export const declineAnswerWithinMs = DECLINE_WAIT_MS + DECLINE_ANSWER_MARGIN_MS;

// A sha256 as the runner passes it to decline: 64 lower-case hex digits, nothing else.
export const isSha256 = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);

// How long the Mac watches a Dev's session take a sentence after typing it (#200039688): no prompt by then is
// "not taken" (a dialog no hook sees took the keys). The phone waits a little longer, to hear that answer.
export const TAKEN_WAIT_MS = 10_000;
const TAKEN_ANSWER_MARGIN_MS = 3_000;
export const takenAnswerWithinMs = TAKEN_WAIT_MS + TAKEN_ANSWER_MARGIN_MS;

// The PIN lock on a remote panel's merge, Accept and Reject (#200040231). A remote panel sends the four-digit PIN as
// "pin" in the body of the press itself — POST /api/actions (a merge), /api/accept or /api/reject — when the runner
// said it is locked; the runner judges it and takes it off before the press goes on. Only through the tailnet: on the
// cable the runner refuses a body with it, as any other field it does not know.
// POST /api/touch with { v: 1 } is the panel's report of touch or wheel input: it keeps an unlocked panel unlocked.
//   locked: nobody touched the panel for 15 minutes — send the PIN with the press, or unlock it on the Mac.
//   wrong-pin: the PIN was not the one set on the Mac.  pin-blocked: five wrong PINs in a row — reset it on the Mac.
//   no-pin: no PIN is set on the Mac yet, so none of the three runs from a remote panel.
export const PIN_FIELD = "pin";
export const TOUCH_PATH = "/api/touch";
export type LockError = "locked" | "wrong-pin" | "pin-blocked" | "no-pin";
export const LOCK_ERROR_STATUS: Record<LockError, number> = { locked: 423, "pin-blocked": 423, "wrong-pin": 403, "no-pin": 403 };

// held: a sentence the Mac holds until its Dev is at the input prompt (#200039724) — the press is done, it is not sent yet.
export type ActionResponse = { ok: true; held?: true } | { ok: false; error: ActionError };

// not-taken is a sentence's (#200039688): it was typed, but the Dev's session took no prompt within TAKEN_WAIT_MS.
// not-opened and status-unknown are an Accept's (#200039656): acceptance was not opened for that merge through the
// runner's link, or Tracker Boot's status could not be read to see it is Delivered. no-tracker-key too (#200039715):
// the Mac has no TRACKER_BOOT_API_KEY, so the Accept helper changed nothing.
// unreachable is the phone's own: the runner did not answer at all. answered-at-mac and not-waiting are a
// permission answer's (#200039300): the prompt was answered in the terminal, or no hook waits for the phone any more.
export type ActionError =
  | "not-paired"
  | "bad-request"
  | "not-pending"
  | "already-ran"
  | "busy"
  | "not-at-prompt"
  | "not-taken"
  | "not-allowed"
  | "not-supported-yet"
  | "failed"
  | "review-changed"
  | "pr-changed"
  | "answered-at-mac"
  | "not-waiting"
  | "not-opened"
  | "status-unknown"
  | "no-tracker-key"
  | LockError
  | "unreachable";

const MAX_ID = 200;

// The runner trusts nothing it receives: anything that is not exactly this shape is refused.
export function parseActionRequest(body: unknown): ActionRequest | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const r = body as Record<string, unknown>;
  if (r.v !== WIRE_VERSION || typeof r.id !== "string" || r.id.length === 0 || r.id.length > MAX_ID) return null;
  if (Object.keys(r).some((key) => key !== "v" && key !== "id" && key !== "reviewSha")) return null;
  if ("reviewSha" in r && !isSha256(r.reviewSha)) return null;
  return { v: WIRE_VERSION, id: r.id, ...(isSha256(r.reviewSha) ? { reviewSha: r.reviewSha } : {}) };
}

// POST /api/permission → Allow once or Deny on a permission prompt (#200039300). Only the stop's id (the hook's own
// id for that prompt) and the decision go to the Mac; there is no "always allow".
export type PermissionAnswerRequest = { v: typeof WIRE_VERSION; id: string; decision: PermissionDecision };

export function parsePermissionAnswer(body: unknown): PermissionAnswerRequest | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const r = body as Record<string, unknown>;
  if (r.v !== WIRE_VERSION || typeof r.id !== "string" || r.id.length === 0 || r.id.length > MAX_ID) return null;
  if (r.decision !== "allow" && r.decision !== "deny") return null;
  if (Object.keys(r).some((key) => key !== "v" && key !== "id" && key !== "decision")) return null;
  return { v: WIRE_VERSION, id: r.id, decision: r.decision };
}

// POST /api/question → an option picked in a Dev's question (#200039396). Only the stop's id and the option's place
// among those the phone showed go to the Mac — never a label or free text; the hook takes the label from the dialog.
export type QuestionAnswerRequest = { v: typeof WIRE_VERSION; id: string; option: number };

export function parseQuestionAnswer(body: unknown): QuestionAnswerRequest | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const r = body as Record<string, unknown>;
  if (r.v !== WIRE_VERSION || typeof r.id !== "string" || r.id.length === 0 || r.id.length > MAX_ID) return null;
  if (!Number.isInteger(r.option) || (r.option as number) < 0) return null;
  if (Object.keys(r).some((key) => key !== "v" && key !== "id" && key !== "option")) return null;
  return { v: WIRE_VERSION, id: r.id, option: r.option as number };
}

// POST /api/accept → Accept from the panel (#200039656). Only whose story it is goes to the Mac — never a status:
// the Mac checks that the story is Delivered and that its acceptance was opened, and only then records the Accept for
// the PM session, which marks it Accepted in Tracker Boot. report: the message stop's id, for a report-only Chore
// (#200039700) — the Mac checks it is that Dev's report now.
export type AcceptRequest = { v: typeof WIRE_VERSION; product: string; dev: string; story: number; report?: string };

const isName = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= MAX_ID;

export function parseAcceptRequest(body: unknown): AcceptRequest | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const r = body as Record<string, unknown>;
  if (r.v !== WIRE_VERSION || !isName(r.product) || !isName(r.dev)) return null;
  if (!Number.isSafeInteger(r.story) || (r.story as number) <= 0) return null;
  if (r.report !== undefined && !isName(r.report)) return null;
  if (Object.keys(r).some((key) => !["v", "product", "dev", "story", "report"].includes(key))) return null;
  return { v: WIRE_VERSION, product: r.product, dev: r.dev, story: r.story as number, ...(r.report === undefined ? {} : { report: r.report }) };
}

// POST /api/reject → Reject from the panel (#200039728): the same body as an Accept of a merge — whose story it is,
// nothing else. The Mac checks it may be rejected exactly as for an Accept, then runs the Dev's ready; ready-guard
// decides whether the reason is on the story yet.
export type RejectRequest = { v: typeof WIRE_VERSION; product: string; dev: string; story: number };

export function parseRejectRequest(body: unknown): RejectRequest | null {
  const accept = parseAcceptRequest(body);
  return accept && accept.report === undefined ? { v: WIRE_VERSION, product: accept.product, dev: accept.dev, story: accept.story } : null;
}

// POST /api/mac-key → bring an app forward on the Mac (#200039686). Only which key goes to the Mac — never an app
// name or a path: the runner knows the four apps by bundle id and opens nothing else. In the panel's order.
export const MAC_KEYS = ["claude", "chrome", "terminal", "slack"] as const;
export type MacKey = (typeof MAC_KEYS)[number];
// gesture (#200039705): every tap goes at once as "tap"; a second tap on the Terminal key within 300 ms goes as
// "double" (a new Terminal window). Only Terminal has a double tap. A press without it is a tap.
export const MAC_KEY_GESTURES = ["tap", "double"] as const;
export type MacKeyGesture = (typeof MAC_KEY_GESTURES)[number];
export type MacKeyRequest = { v: typeof WIRE_VERSION; key: MacKey; gesture?: MacKeyGesture };

export const isMacKey = (value: unknown): value is MacKey => (MAC_KEYS as readonly unknown[]).includes(value);
const isMacKeyGesture = (value: unknown): value is MacKeyGesture => (MAC_KEY_GESTURES as readonly unknown[]).includes(value);
export const hasDoubleTap = (key: MacKey) => key === "terminal";

export function parseMacKeyRequest(body: unknown): MacKeyRequest | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const r = body as Record<string, unknown>;
  if (r.v !== WIRE_VERSION || !isMacKey(r.key)) return null;
  if (Object.keys(r).some((key) => key !== "v" && key !== "key" && key !== "gesture")) return null;
  if (r.gesture === undefined) return { v: WIRE_VERSION, key: r.key };
  if (!isMacKeyGesture(r.gesture) || (r.gesture === "double" && !hasDoubleTap(r.key))) return null;
  return { v: WIRE_VERSION, key: r.key, gesture: r.gesture };
}
