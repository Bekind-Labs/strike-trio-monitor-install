// Types for acceptance-run.mjs (#200040207) — approve-and-merge runs it with plain Node, the tests import it.
export type AcceptanceRun = { headSha: string; status: string; conclusion: string; url: string }
export type AcceptanceVerdict = { verdict: "none" | "pending" | "confirmed" | "failed"; url: string }
export function repoFromReleaseUrl(url: string): string | null
export function judgeAcceptanceRuns(runs: AcceptanceRun[], sha: string): AcceptanceVerdict
export function fetchRuns(repo: string, sha: string): AcceptanceRun[]
export function acceptanceRunExitCode(
  sha: string,
  readRuns: () => AcceptanceRun[],
  print: (line: string) => void,
  wait: { pollMs: number; timeoutMs: number; sleep: (ms: number) => Promise<unknown> },
): Promise<number>
