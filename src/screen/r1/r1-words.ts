// What the R1's layout says (#200039622), kept apart from its markup so the words live in one place.
import type { NextAction } from "../../monitor/types";
import { PR_BUTTON_LABEL } from "../run-command";
import { type Runnable, runnableOf } from "../runnable";
import { waitedCount } from "../waited";

// A small tile's time: "NOW", "14M", "2H" — the Flip's count (waited.ts, #200039722), in the R1's format.
export function shortWaited(since: number, now: number): string {
  const waited = waitedCount(since, now);
  if (waited.unit === "now") return "NOW";
  return `${waited.count}${waited.unit === "minutes" ? "M" : "H"}`;
}

// The R1's own words for the commands the panel can press (the list and its matcher: runnable.ts, #200039722).
const COMMAND_NAMES: Record<Runnable, string> = { "approve-and-merge": "Approve & merge", ready: "Ready", decline: "Decline", pr: PR_BUTTON_LABEL };

// The bottom bar's words for a next action (the stylesheet uppercases them).
export function actionName(action: NextAction): string {
  switch (action.kind) {
    case "command": {
      const known = runnableOf(action);
      return known ? COMMAND_NAMES[known] : `Run ${action.command}`;
    }
    case "say":
      return `Send “${action.say}”`;
    case "answer":
      return "Send answer";
    case "permission":
      return action.decision === "allow" ? "Allow" : "Deny";
  }
}

// The second tap's words (#200039624): what the confirm tile asks, and what the bar under it says the tap does. Only
// a decline asks twice; a merge drains (#200039655).
export type AskKind = "decline";
export const ASK_WORDS: Record<AskKind, { question: string; verb: string }> = {
  decline: { question: "DECLINE?", verb: "To decline" },
};

// The merge card's hint (#200039655): before the first notch, then while it drains.
export const DRAIN_HINT = { start: "Turn the wheel down", turning: "Stop and it fills back" };

// A sentence to send on the big tile (#200039698, R1SayLocked / R1SayOpen): whose turn it is, and the stage's place
// once its preview was opened (the stylesheet uppercases them).
export const YOUR_TURN = "Your turn";
export const PREVIEW_OPENED = "✓ Preview";
