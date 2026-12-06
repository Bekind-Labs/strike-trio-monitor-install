import { useRef, useState } from "react";
import type { NextAction } from "../../monitor/types";
import type { ActionError, ActionResponse } from "../../monitor/wire";
import { reviewOf } from "../run-command";

export type RunAction = (id: string, reviewSha?: string) => Promise<ActionResponse>;
// queued: the Mac holds the sentence until its Dev is at the input prompt (#200039724).
type Run = { id: string } & ({ step: "sending" } | { step: "running" } | { step: "queued" } | { step: "refused"; error: ActionError });

// Running a next action from the R1's bar (#200039624), through the same runner call as the phone's button. A
// decline sends the sha of the review it showed, as the phone's confirmed decline does (#200039292). One run at a
// time: a double tap sends once. What a run came to belongs to its action: a new action starts unpressed.
export function useR1Run(onRun?: RunAction) {
  const [run, setRun] = useState<Run | null>(null);
  const sending = useRef(false);

  // Answers what the Mac said, or undefined when nothing was sent.
  async function start(action: NextAction): Promise<ActionResponse | undefined> {
    if (!onRun || sending.current) return undefined;
    sending.current = true;
    setRun({ id: action.id, step: "sending" });
    const review = reviewOf(action);
    const reply = await (review ? onRun(action.id, review.sha) : onRun(action.id));
    sending.current = false;
    setRun(reply.ok ? { id: action.id, step: reply.held ? "queued" : "running" } : { id: action.id, step: "refused", error: reply.error });
    return reply;
  }

  const runOf = (next: NextAction | undefined) => (run && next && run.id === next.id ? run : null);
  return { runOf, start };
}
