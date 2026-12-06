// Types for ready-guard.mjs (#200039678) — ready-*.command runs it with plain Node; tests import it.
export type WorktreeFacts = { changed: string[]; pending: string[] };
export type ReadyInput = {
  status: string | null;
  openPr: boolean | null;
  worktreeExists: boolean;
  recordedStory: string;
  story: string;
  facts: WorktreeFacts | null;
  // #200039728: whether a Rejected story has its reason on it — null when it could not be read. Only Rejected reads it.
  reason?: boolean | null;
};
export type ReadyAction = "reset" | "keep" | "block" | "unsure";
export type ReadyDecision = { action: ReadyAction; reason: string };
export function decideReady(input: ReadyInput): ReadyDecision;
export function worktreeFacts(worktree: string, dev: string): WorktreeFacts | null;
export const MESSAGES: Record<ReadyAction, (input: { dev: string; story: string; reason: string; facts?: WorktreeFacts | null }) => string[]>;
export function reasonOnStory(input: { lastCommentAt: number | null; mergedAt: number | null }): boolean | null;
export function parseLastCommentAt(json: unknown): number | null;
export function mergedAtOf(repoDir: string, story: string): number | null;
// #200039707: the stop ready leaves for the runner and the PM session — null when ready goes on.
export function readyStopOf(decision: ReadyDecision, facts: WorktreeFacts | null): { reason: string; detail?: string } | null;
