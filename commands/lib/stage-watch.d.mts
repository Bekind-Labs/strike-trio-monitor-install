// Types for stage-watch.mjs (#200039545) — the PM session's listener runs it with plain Node, the runner and the
// tests import it.
import type { PmEvent, ReadOpenPr } from "./pr-line.mjs";

export type { GhAnswer, OpenPr, PmEvent, ReadOpenPr } from "./pr-line.mjs";
export { createGhOpenPrReader, openPrOf, parseGitHubRemote, PR_WAIT_MS, prEventOf, remoteUrlOf } from "./pr-line.mjs";
export type { CurrentStory } from "./current-story.mjs";
export { currentStory, parseCurrentStory } from "./current-story.mjs";
export type Trace = "merged" | "pushed" | "none";
export type TraceDetail = { trace: Trace; sha: string | null; at?: number | null };
export type ReadTraceDetail = (repo: string, dev: string, storyId: number) => Promise<TraceDetail | null>;
export type WatchedProject = { repo: string; devs: string[] };

export const PM_EVENTS_FILE: string;
export const PR_ASK_EVERY_MS: number;
export const readTraceDetail: ReadTraceDetail;
export function eventsOf(dev: string, story: number, trace: TraceDetail | null): PmEvent[];
export function appendEvents(repo: string, events: PmEvent[], at: number): void;
export type ReadPreview = (site: string) => Promise<string | null>;
export function createPmEventWatch(options: { readTraceDetail?: ReadTraceDetail; readOpenPr: ReadOpenPr; readPreview?: ReadPreview; stateDir?: string; now?: () => number }): { tick(projects: WatchedProject[]): Promise<void> };
export const PUSH_WAIT_MS: number;
export function pushEventOf(dev: string, story: number, sha: string, report: boolean, preview: boolean | null): PmEvent;
export function previewOf(repo: string, dev: string): string | null;
export function reportAt(repo: string, dev: string): number | null;
export const readServedVersion: ReadPreview;
export function devsOf(repo: string): string[];
export const LOCK_STALE_MS: number;
export function askedEventOf(dev: string, story: number, id: string): PmEvent;
