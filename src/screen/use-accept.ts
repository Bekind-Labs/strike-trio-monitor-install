import { useRef, useState } from "react";
import type { ActionError, ActionResponse } from "../monitor/wire";
import type { AcceptWait } from "./accept-waits";

// report: the message id of a report-only Chore's report (#200039700).
export type AcceptStory = (product: string, dev: string, story: number, report?: string) => Promise<ActionResponse>;
type Run = { step: "idle" } | { step: "sending" } | { step: "accepted" } | { step: "refused"; error: ActionError };

// Accept from the panel (#200039656), on the Flip and the R1: one Accept at a time — a second drain while the first is
// on its way sends nothing. Answers what the Mac said, or undefined when nothing could accept it.
export function useAccept(onAccept: AcceptStory | undefined) {
  const [run, setRun] = useState<Run>({ step: "idle" });
  const sending = useRef(false);
  async function accept({ product, dev, story, report }: AcceptWait): Promise<ActionResponse | undefined> {
    if (!onAccept || sending.current) return undefined;
    sending.current = true;
    setRun({ step: "sending" });
    const reply = report ? await onAccept(product, dev, story, report.id) : await onAccept(product, dev, story);
    sending.current = false;
    setRun(reply.ok ? { step: "accepted" } : { step: "refused", error: reply.error });
    return reply;
  }
  return { run, accept };
}

// Reject from the panel (#200039728), on the Flip and the R1: one Reject at a time, as for an Accept. A Chore's report
// is never rejected — the Mac refuses a story that is not Delivered.
export type RejectStory = (product: string, dev: string, story: number) => Promise<ActionResponse>;
// rejected names the story it was for, so another Dev's story is not said to be rejected.
type RejectRun = { step: "idle" } | { step: "sending" } | { step: "rejected"; story: string } | { step: "refused"; error: ActionError };
export const judgedKey = ({ product, dev, story }: { product: string; dev: string; story: number }) => `${product}/${dev}/${story}`;

export function useReject(onReject: RejectStory | undefined) {
  const [run, setRun] = useState<RejectRun>({ step: "idle" });
  const sending = useRef(false);
  async function reject({ product, dev, story }: AcceptWait): Promise<ActionResponse | undefined> {
    if (!onReject || sending.current) return undefined;
    sending.current = true;
    setRun({ step: "sending" });
    const reply = await onReject(product, dev, story);
    sending.current = false;
    setRun(reply.ok ? { step: "rejected", story: judgedKey({ product, dev, story }) } : { step: "refused", error: reply.error });
    return reply;
  }
  return { run, reject };
}
