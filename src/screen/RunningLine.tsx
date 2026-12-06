import type { CSSProperties } from "react";
import { PROGRESS_TURN_MS } from "../design/motion";
import { STARTING_TEXT, targetOf } from "./run-command";
import type { CardColour } from "./TrackCard";
import type { Starting } from "./use-starting";

// What runs on the Mac after a press, said as a plain line, never inside a button shape (#200039685): a button shape
// means "press me". progress adds the small turning mark while the Mac is still at it (after READY).
export function RunningLine({ text, progress = false }: { text: string; progress?: boolean }) {
  return (
    <p className="next-action-running" role="status">
      {progress && <span className="progress-mark" aria-hidden="true" style={{ "--progress-turn": `${PROGRESS_TURN_MS}ms` } as CSSProperties} />}
      {text}
    </p>
  );
}

// After READY, once the action has left the pending list (#200039685): its Dev's card, who it is for, and the plain
// line where the button was — until the Dev has started.
export function StartingCard({ who, colour }: { who: Starting; colour: CardColour }) {
  return (
    <div className={`next-action actions-card actions-card-${colour}`}>
      <p className="next-action-to">{targetOf(who)}</p>
      <RunningLine text={STARTING_TEXT} progress />
    </div>
  );
}
