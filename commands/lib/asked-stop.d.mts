// Types for asked-stop.mjs (#200039689) — the PM session's helpers run it with plain Node, the runner imports it.
export type Asked = { dev: string; id: string; since: number; message: string };
export const DEFAULT_STATE_DIR: string;
export function isReport(text: string): boolean;
export function isCheckReply(text: string): boolean;
export function sessionName(repo: string, dev: string): string;
export function readAsked(stateDir: string, repo: string, dev: string): Asked | null;
