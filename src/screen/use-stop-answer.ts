import { useState } from "react";
import type { Stop } from "../monitor/types";
import type { ActionError, ActionResponse } from "../monitor/wire";
import { answerRefusalText } from "./run-command";

// Sending an answer to a Dev's stop from the phone — a permission prompt (#200039300) or a question (#200039396).
// One answer at a time: while one is on its way every button is disabled, so a double tap sends once. An answer
// that went, or one the Mac says was already given at the Mac, closes with a line that stays after the card
// clears (onAnswered); any other refusal stays on the card so the PM can try again or turn to the terminal.
export function useStopAnswer(stop: Stop, onAnswered: (note: string) => void) {
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<ActionError | null>(null);

  async function send(press: () => Promise<ActionResponse>, done: string) {
    if (sending) return;
    setSending(true);
    setRefused(null);
    const reply = await press();
    setSending(false);
    if (reply.ok) return onAnswered(done);
    if (reply.error === "answered-at-mac") return onAnswered(answerRefusalText(reply.error, stop));
    setRefused(reply.error);
  }

  return { sending, refusal: refused && answerRefusalText(refused, stop), send };
}
