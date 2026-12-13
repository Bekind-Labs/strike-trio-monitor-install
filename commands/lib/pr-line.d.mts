// Types for pr-line.mjs (#200039680, CI from GitHub #200040063) — stage-watch.mjs runs it and re-exports the open-PR reader.
export type OpenPr = { state: "open"; number: number; openedAt?: number; head?: string } | { state: "none" } | { state: "unreadable" };
export type ReadOpenPr = (repo: string, dev: string) => Promise<OpenPr>;
export type PmEvent = { key: string; text: string };
export type GhAnswer = { ok: boolean; out: string };

export const PR_WAIT_MS: number;
export function hasPrCi(repo: string): boolean;
export type PrChecks = { state: "done"; failed: string[] } | { state: "pending" } | { state: "none" } | { state: "unreadable" };
export type ReadPrChecks = (repo: string, head: string) => Promise<PrChecks>;
export function prEventOf(dev: string, story: number, number: number, ci?: { failed: string[] } | "not found" | null): PmEvent;
export function prChecksOf(body: unknown): PrChecks;
export function prKey(story: number, number: number): string;
export function parseGitHubRemote(url: string): { owner: string; name: string } | null;
export function remoteUrlOf(repo: string): Promise<string | null>;
export function openPrOf(pulls: unknown): OpenPr;
export function createGhOpenPrReader(options?: { runGh?: (args: string[]) => Promise<GhAnswer>; remoteUrl?: (repo: string) => Promise<string | null> }): ReadOpenPr;
export function createGhPrChecksReader(options?: { runGh?: (args: string[]) => Promise<GhAnswer>; remoteUrl?: (repo: string) => Promise<string | null> }): ReadPrChecks;
