import { useState } from "react";
import type { NextAction } from "../monitor/types";
import type { ActionError, ActionResponse } from "../monitor/wire";
import { isOnePress, reviewOf } from "./run-command";

export type RunAction = (id: string, reviewSha?: string) => Promise<ActionResponse>;

// queued: the Mac holds the sentence until its Dev is at the input prompt (#200039724).
type Press = { step: "idle" } | { step: "confirming" } | { step: "sending" } | { step: "running" } | { step: "queued" } | { step: "refused"; error: ActionError };

// Press → confirm → run (#200039291). Confirm is disabled while sending, so a double tap sends once.
// A sentence (#200039290) or a reply (#200039301) skips the confirmation: it is the step the PM session already
// decided, and it merges or resets nothing. Its button is disabled while sending, so a double tap sends once too.
export function usePress(action: NextAction, onRun: RunAction | undefined) {
  const [press, setPress] = useState<Press>({ step: "idle" });
  // Answers what the Mac said, or undefined when nothing could run it.
  async function confirm(): Promise<ActionResponse | undefined> {
    if (!onRun) return undefined;
    setPress({ step: "sending" });
    // A decline sends the sha of the body on screen, so the Mac submits only what was shown (#200039292).
    const review = reviewOf(action);
    const reply = await (review ? onRun(action.id, review.sha) : onRun(action.id));
    setPress(reply.ok ? { step: reply.held ? "queued" : "running" } : { step: "refused", error: reply.error });
    return reply;
  }
  const ask = () => (isOnePress(action) ? void confirm() : setPress({ step: "confirming" }));
  return { press, ask, cancel: () => setPress({ step: "idle" }), confirm };
}
