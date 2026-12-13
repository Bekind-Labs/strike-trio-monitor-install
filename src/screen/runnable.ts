// The commands the panel can press, each for its own Dev only (ready: #200039293, decline: #200039292) — one list
// and one matcher for the Flip (run-command.ts) and the R1 (r1-words.ts), so a new command is added once (#200039722).
import type { NextAction } from "../monitor/types";

// pr: the PR button (Strike Trio 2.2.0) — the Mac opens the Dev's PR as the bot, in place of the "PR해" sentence.
export const RUNNABLE = ["approve-and-merge", "ready", "decline", "pr"] as const;
export type Runnable = (typeof RUNNABLE)[number];

// A command action names its file "<name>-<dev>.command".
export function runnableOf(action: NextAction): Runnable | null {
  if (action.kind !== "command") return null;
  return RUNNABLE.find((name) => action.command === `${name}-${action.dev}.command`) ?? null;
}
