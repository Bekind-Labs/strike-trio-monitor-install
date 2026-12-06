// Reads the next actions the registered projects' PM sessions set (#200039288, #200039294).
// Input is Strike Trio's next-action file format v1:
//   <repo>/.strike-trio/next/<dev>.json — written by commands/lib/next-action.mjs (the format's definition)
//   <repo>/.strike-trio/ran/<dev>.json  — written by ready / approve-and-merge / decline when they run
// The runner only reads these folders, never writes them. Anything it does not understand shows no button
// and is logged once (the phone asks every 2 s; the log would drown otherwise). runner/next-actions.test.ts
// feeds this reader what next-action.mjs actually writes, so the two cannot drift apart unnoticed.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextAction, NextActionKind, PreviewLink } from "../src/monitor/types.ts";
import type { Project } from "./config.ts";
import { previewPage } from "./preview-opens.ts";

export type Log = (message: string) => void;

const FORMAT_VERSION = 1;
// The commands a next action may name; run-action.ts checks the same list again before opening one.
export const COMMANDS = ["ready", "approve-and-merge", "decline"];
// The three fixed sentences to a Dev, Korean and English (next-action.mjs SAY_PATTERNS).
const SAY_PATTERNS = [
  /^PR해$/,
  /^#\d+ 코멘트 읽고 반영해줘$/,
  /^PR 리뷰 읽고 반영해줘$/,
  /^PR it$/,
  /^read the comments on #\d+ and apply them$/,
  /^read the PR review and apply it$/,
];

// Exactly one of the three sentences, on one line: run-action.ts checks again before typing it.
export const isFixedSentence = (text: unknown): text is string => typeof text === "string" && SAY_PATTERNS.some((pattern) => pattern.test(text));

// The PM session's reply to a Dev's question (#200039301), typed as it is: one line, no control characters — a
// newline would submit early, an escape code would reach the terminal — and not starting with "!", "/" or "#"
// once leading spaces are gone: the input box runs those as a shell command (no permission prompt), a slash
// command or a memory note, never as an answer (PR #51 review). run-action.ts checks again before typing it.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
const INPUT_BOX_COMMAND = /^\s*[!/#]/;
export const isOneLineReply = (text: unknown): text is string =>
  typeof text === "string" && text.trim().length > 0 && !CONTROL.test(text) && !INPUT_BOX_COMMAND.test(text);

// "PR해" in either language: the one sentence that waits for the Dev's preview (#200039563).
const PR_IT = ["PR해", "PR it"];
// A page on the Dev's own preview, as next-action.mjs isPreviewPage writes it: a path, query or hash, never an address.
const isPreviewPage = (page: unknown): page is string => typeof page === "string" && /^[/?#][^\s\\]*$/.test(page) && !page.startsWith("//");

// What to check on the Mac (#200039690), as next-action.mjs isCheckLine writes it: one line of at most 120 characters.
const CHECK_MAX = 120;
const isCheckLine = (check: unknown): check is string => typeof check === "string" && check.trim().length > 0 && check.length <= CHECK_MAX && !CONTROL.test(check);

class Refused extends Error {}

const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isNumberOrNull = (value: unknown): value is number | null => value === null || (Number.isInteger(value) && (value as number) > 0);

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null; // No file: nothing was set, or nothing has run.
  }
}

function parseJson(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {
    // Reported below with the rest.
  }
  throw new Refused("not a JSON object");
}

// The kind-specific part, checked as strictly as next-action.mjs writes it.
function kindPart(file: Record<string, unknown>, dev: string): NextActionKind {
  switch (file.kind) {
    case "command": {
      const allowed = COMMANDS.map((command) => `${command}-${dev}.command`);
      if (!allowed.includes(file.command as string)) throw new Refused(`command ${JSON.stringify(file.command)} is not on the allowlist (${allowed.join(", ")})`);
      return { kind: "command", command: file.command as string };
    }
    case "say":
      if (!isFixedSentence(file.say)) {
        throw new Refused(`sentence ${JSON.stringify(file.say)} is not one of the three fixed sentences`);
      }
      return { kind: "say", say: file.say };
    case "answer":
      if (!isOneLineReply(file.answer)) throw new Refused(`answer ${JSON.stringify(file.answer)} is empty or not one line`);
      // Why the PM session picked it, when the answer names an option of a question (#200039396).
      return { kind: "answer", answer: file.answer, ...(isText(file.reason) ? { reason: file.reason } : {}) };
    case "permission": {
      const { decision, reason } = file;
      if (decision !== "allow" && decision !== "deny") throw new Refused(`decision ${JSON.stringify(decision)} is not allow or deny`);
      return { kind: "permission", decision, ...(isText(reason) ? { reason } : {}) };
    }
    default:
      throw new Refused(`kind ${JSON.stringify(file.kind)} is unknown`);
  }
}

// The page the PM session gave, or none; anything else refuses the whole action.
function pageOf(file: Record<string, unknown>): string | null {
  if (file.page === undefined) return null;
  if (file.kind !== "say" || !isPreviewPage(file.page)) throw new Refused(`page ${JSON.stringify(file.page)} is not a path on the Dev's preview`);
  return file.page;
}

// Whether "PR해" waits for the Dev's preview. The PM session marks a story with nothing to see on screen as
// "preview": "none" (#200039652) — only on "PR해", as next-action.mjs writes it; anything else refuses the action.
function wantsPreview(file: Record<string, unknown>): boolean {
  if (file.preview === undefined) return true;
  if (file.preview !== "none" || file.kind !== "say" || !PR_IT.includes(file.say as string) || file.page !== undefined) {
    throw new Refused(`preview ${JSON.stringify(file.preview)} fits only "PR해", as "none", without a page`);
  }
  return false;
}

// What to check on the Mac, or none; only with "preview": "none", as next-action.mjs writes it — anything else refuses.
function checkOf(file: Record<string, unknown>): string | null {
  if (file.check === undefined) return null;
  if (file.preview !== "none" || !isCheckLine(file.check)) throw new Refused(`check ${JSON.stringify(file.check)} fits only "PR해" with "preview": "none", as one line of at most ${CHECK_MAX} characters`);
  return file.check;
}

function toNextAction(file: Record<string, unknown>, product: string, dev: string): NextAction {
  if (file.version !== FORMAT_VERSION) throw new Refused(`format version ${JSON.stringify(file.version)} is unknown (expected ${FORMAT_VERSION})`);
  if (file.dev !== dev) throw new Refused(`dev ${JSON.stringify(file.dev)} does not match the file name`);
  const createdAt = typeof file.created_at === "string" ? Date.parse(file.created_at) : NaN;
  if (Number.isNaN(createdAt)) throw new Refused(`created_at ${JSON.stringify(file.created_at)} is not a time`);
  if (!isText(file.id) || !isText(file.text) || !isNumberOrNull(file.story) || !isNumberOrNull(file.pr)) {
    throw new Refused("id, text, story or pr is missing or malformed");
  }
  return { id: file.id, product, dev, story: file.story, pr: file.pr, text: file.text, createdAt, ...kindPart(file, dev) };
}

// A command action is done once that command ran after the action was set. A ran file we cannot read
// counts as not run: the button stays rather than vanish on a guess.
function alreadyRan(action: NextAction, ranText: string | null): boolean {
  if (action.kind !== "command" || ranText === null) return false;
  try {
    const ran = JSON.parse(ranText) as Record<string, unknown>;
    return ran.command === action.command && typeof ran.at === "string" && Date.parse(ran.at) > action.createdAt;
  } catch {
    return false;
  }
}

export const isDecline = (action: NextAction): boolean => action.kind === "command" && action.command === `decline-${action.dev}.command`;

// A decline carries the body it would submit (#200039292), read fresh on every poll; none when there is no body.
function withReview(action: NextAction & { kind: "command" }, repo: string): NextAction {
  const body = readText(join(repo, ".review-body.md"));
  if (body === null) return action;
  return { ...action, review: { body, sha: createHash("sha256").update(body).digest("hex") } };
}

// Every pending action across projects and Devs, oldest first (#200039294): the phone shows one at a time
// and none is lost when two PM sessions set actions at the same time.
// pending() also says which registered project each action came from — the run path needs the repo
// (#200039291); the phone only gets read().
export type Pending = { action: NextAction; project: Project };
// The commit a Dev pushed for its current story, or null when the Mac cannot tell (#200039563).
export type PushedSha = (repo: string, dev: string) => string | null;

// The preview "PR해" opens first (#200039563), only when the project gives this Dev a preview address. The page
// is resolved against that address and must stay on it. open: the runner's own link to it, which records the
// opening (#200039579) — the R1 opens that in the panel's tab (#200039666); none when the push is unknown.
function previewOf(project: Project, dev: string, page: string | null, pushedSha: PushedSha): PreviewLink | null {
  const base = project.previews?.[dev];
  if (!base) return null;
  const url = page === null ? base : previewPage(base, page);
  if (url === null) return null;
  const sha = pushedSha(project.repo, dev);
  if (sha === null) return { url, sha };
  const link = `/open/${encodeURIComponent(project.product)}/${encodeURIComponent(dev)}/${encodeURIComponent(sha)}`;
  return { url, sha, open: page === null ? link : `${link}?page=${encodeURIComponent(page)}` };
}

const noPush: PushedSha = () => null;

// Told of each story whose "PR해" the PM session marked as having nothing to see on screen (#200039690), on every
// read, with what to check on the Mac when it gave that.
export type NoteMacSide = (product: string, dev: string, story: number, check: string | null) => void;

// Told of the page each story's "PR해" opens its preview on, or null for the front page (#200039691), on every read.
export type NoteStoryPage = (product: string, dev: string, story: number, page: string | null) => void;

export function createNextActionReader({ log, pushedSha = noPush, macSide = () => {}, storyPage = () => {} }: { log: Log; pushedSha?: PushedSha; macSide?: NoteMacSide; storyPage?: NoteStoryPage }): { read(projects: Project[]): NextAction[]; pending(projects: Project[]): Pending[] } {
  // Per file, the content last refused: logged when it first appears, not on every poll.
  const refusedContent = new Map<string, string>();

  function readOne(project: Project, dev: string): NextAction | null {
    const { repo, product } = project;
    const path = join(repo, ".strike-trio", "next", `${dev}.json`);
    const text = readText(path);
    if (text === null) return null;
    try {
      const file = parseJson(text);
      const action = toNextAction(file, product, dev);
      const page = pageOf(file);
      const previewWanted = wantsPreview(file);
      const check = checkOf(file);
      refusedContent.delete(path);
      if (!previewWanted && action.story !== null) macSide(product, dev, action.story, check);
      if (alreadyRan(action, readText(join(repo, ".strike-trio", "ran", `${dev}.json`)))) return null;
      if (action.kind === "command" && isDecline(action)) return withReview(action, repo);
      if (action.kind !== "say" || !PR_IT.includes(action.say) || !previewWanted) return action;
      if (action.story !== null) storyPage(product, dev, action.story, page);
      const preview = previewOf(project, dev, page, pushedSha);
      return preview ? { ...action, preview } : action;
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      if (refusedContent.get(path) !== text) log(`⚠️ Next action not shown — ${path}: ${error.message}`);
      refusedContent.set(path, text);
      return null;
    }
  }

  function pending(projects: Project[]): Pending[] {
    return projects
      .flatMap((project) => project.devs.map((dev) => ({ action: readOne(project, dev), project })))
      .filter((found): found is Pending => found.action !== null)
      .sort((a, b) => a.action.createdAt - b.action.createdAt);
  }

  return { pending, read: (projects) => pending(projects).map(({ action }) => action) };
}
