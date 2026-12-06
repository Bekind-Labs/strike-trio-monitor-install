// Types for pr-line.mjs (#200039680) — stage-watch.mjs runs it and re-exports the open-PR reader.
export type OpenPr = { state: "open"; number: number; openedAt?: number } | { state: "none" } | { state: "unreadable" };
export type ReadOpenPr = (repo: string, dev: string) => Promise<OpenPr>;
export type PmEvent = { key: string; text: string };
export type GhAnswer = { ok: boolean; out: string };

export const PR_WAIT_MS: number;
export function ciOf(reportText: string): string | null;
export function hasPrCi(repo: string): boolean;
export function isPrReport(report: { at: number; text: string } | null, openedAt: number, ci: boolean): boolean;
export function prEventOf(dev: string, story: number, number: number, report: { text: string } | null, ci?: boolean): PmEvent;
export function prKey(story: number, number: number): string;
export function parseGitHubRemote(url: string): { owner: string; name: string } | null;
export function remoteUrlOf(repo: string): Promise<string | null>;
export function openPrOf(pulls: unknown): OpenPr;
export function createGhOpenPrReader(options?: { runGh?: (args: string[]) => Promise<GhAnswer>; remoteUrl?: (repo: string) => Promise<string | null> }): ReadOpenPr;
