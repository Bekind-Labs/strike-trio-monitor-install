// Asks Tracker Boot for a story's status (#200039284). The key lives in ~/.strike-trio/.env (set up at
// Strike Trio onboarding) and is read when needed — never copied into config.json, a repo or a log.
import { readFileSync } from "node:fs";

export const TRACKER_BOOT_GRAPHQL_URL = "https://trackerboot.com/graphql";
const TIMEOUT_MS = 5000;
const KEY_LINE = /^TRACKER_BOOT_API_KEY=(.*)$/m;

export type FetchStatus = (storyId: number) => Promise<string | null>;
// When the story's last comment was made (ms since epoch): NO_FEEDBACK when it has none, null when it cannot be
// read (#200039665).
export type FetchLastComment = (storyId: number) => Promise<number | null>;
// No feedback at all: older than any push, and an answer (not a failure) to keep.
export const NO_FEEDBACK = 0;

export function readApiKey(envFile: string): string | null {
  try {
    const key = KEY_LINE.exec(readFileSync(envFile, "utf8"))?.[1].trim();
    return key || null;
  } catch {
    return null; // No env file: the cards still show, only without "Developing".
  }
}

type Options = { fetch: typeof globalThis.fetch; apiKey: () => string | null };

// One read of a story's fields from Tracker Boot: the story, or null on any failure — and null without asking
// when there is no key.
async function askStory({ fetch, apiKey }: Options, storyId: number, fields: string): Promise<Record<string, unknown> | null> {
  const key = apiKey();
  if (!key) return null;
  try {
    const response = await fetch(TRACKER_BOOT_GRAPHQL_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key },
      body: JSON.stringify({ query: `query { story(storyId: "${storyId}") { ${fields} } }` }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const story = ((await response.json()) as { data?: { story?: unknown } | null })?.data?.story;
    return typeof story === "object" && story !== null ? (story as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// One text field of a story, or null on any failure.
const textFetcher =
  (options: Options, field: string) =>
  async (storyId: number): Promise<string | null> => {
    const value = (await askStory(options, storyId, `id ${field}`))?.[field];
    return typeof value === "string" ? value : null;
  };

// Any failure is "no status", never a crash: the card then shows the story without its stage.
export const createStatusFetcher = (options: Options): FetchStatus => textFetcher(options, "status");

// Tracker Boot gives a time as ms since epoch (as Story.createdAt does); an ISO string is read too.
const msOf = (value: unknown) => (typeof value === "number" ? value : typeof value === "string" ? Date.parse(value) : NaN);

// The latest comment's time, NO_FEEDBACK for a story with none. A comment whose time cannot be read makes the whole
// answer unreadable (null) rather than older than it is.
export function createLastCommentFetcher(options: Options): FetchLastComment {
  return async (storyId) => {
    const comments = (await askStory(options, storyId, "comments { createdAt }"))?.comments;
    if (!Array.isArray(comments)) return null;
    const times = comments.map((comment: { createdAt?: unknown } | null) => msOf(comment?.createdAt));
    if (!times.every(Number.isFinite)) return null;
    return times.length === 0 ? NO_FEEDBACK : Math.max(...times);
  };
}

// The story's latest comment (#200039728): when it was made and the start of its words, on one line — REJECT? shows it
// as the reason its Dev starts again with. { at: NO_FEEDBACK, text: "" } for a story with none; null when it cannot be
// read, or its latest comment has no time or words.
export type LatestComment = { at: number; text: string };
export type FetchLatestComment = (storyId: number) => Promise<LatestComment | null>;
// The panel clamps it to two lines; this much always fills them.
export const COMMENT_START_LENGTH = 200;

export function createLatestCommentFetcher(options: Options): FetchLatestComment {
  return async (storyId) => {
    const comments = (await askStory(options, storyId, "comments { createdAt content }"))?.comments;
    if (!Array.isArray(comments)) return null;
    const read = comments.map((comment: { createdAt?: unknown; content?: unknown } | null) => ({ at: msOf(comment?.createdAt), content: comment?.content }));
    if (!read.every(({ at }) => Number.isFinite(at))) return null;
    if (read.length === 0) return { at: NO_FEEDBACK, text: "" };
    const latest = read.reduce((a, b) => (b.at > a.at ? b : a));
    if (typeof latest.content !== "string") return null;
    return { at: latest.at, text: latest.content.replace(/\s+/g, " ").trim().slice(0, COMMENT_START_LENGTH) };
  };
}

// A story's type — Feature, Bug, Chore or Release (#200039700): a Chore has no Finished or Delivered, so the card and
// the panel's Accept tell it by this. null on any failure, as for the status.
export type FetchType = (storyId: number) => Promise<string | null>;
export const createTypeFetcher = (options: Options): FetchType => textFetcher(options, "storyType");
