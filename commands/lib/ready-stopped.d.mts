// Types for ready-stopped.mjs (#200039707) — ready-*.command runs it with plain Node; the runner and tests import it.
import type { WorktreeFacts } from "./ready-guard.mjs";
export const READY_STOP_WORDS: Record<string, string>;
export type ReadyStop = { story: number; reason: string; detail?: string; at: number };
export function recordReadyStop(input: { repo: string; dev: string; story: string | number; reason: string; detail?: string; at?: number }): void;
export function clearReadyStop(repo: string, dev: string): void;
export function readReadyStop(repo: string, dev: string): ReadyStop | null;
export function workNotOnMainDetail(facts: WorktreeFacts | null): string | undefined;
