import type { PermissionAdvice, PermissionDecision, Stop } from "../monitor/types";
import type { ActionResponse } from "../monitor/wire";
import { answeredText, DECISION_LABEL } from "./run-command";
import { useStopAnswer } from "./use-stop-answer";

// Allow once / Deny on a permission prompt (#200039300), with the PM session's advice above the buttons. Allow once
// is always the filled pill and Deny the outlined one; the advice is told only by its "PM: …" line (#200039543).
// A press goes at once, without a confirmation: the PM sees the exact request and the advice, and Allow once
// runs only this one request. Both buttons are disabled while an answer is on its way, so a double tap sends once.
// The buttons show only when the phone can answer (a hook waits for this very stop), the request is on screen
// (nothing is allowed that nobody saw) and there is a Mac to answer. onAnswered keeps a line after the card clears.
type Props = {
  stop: Stop;
  onAnswer?: (id: string, decision: PermissionDecision) => Promise<ActionResponse>;
  onAnswered: (note: string) => void;
  now: () => number;
};

const adviceText = ({ decision, reason }: PermissionAdvice) => `PM: ${DECISION_LABEL[decision]}${reason ? ` — ${reason}` : ""}`;

export function PermissionAnswer({ stop, onAnswer, onAnswered, now }: Props) {
  const { sending, refusal, send } = useStopAnswer(stop, onAnswered);
  const canAnswer = stop.answerable === true && stop.request !== undefined && stop.id !== undefined && onAnswer !== undefined;

  function answer(decision: PermissionDecision) {
    if (canAnswer) void send(() => onAnswer(stop.id!, decision), answeredText(stop, decision, now()));
  }

  return (
    <>
      {stop.advice ? (
        <p className="stop-advice">{adviceText(stop.advice)}</p>
      ) : (
        // The PM session reads the stop itself when told "확인" (#200039299): the phone only says where to ask.
        <p className="stop-hint">Say “확인” in PM session for advice</p>
      )}
      {canAnswer ? (
        <div className="stop-answer-buttons">
          {(["allow", "deny"] as const).map((decision) => (
            <button
              key={decision}
              type="button"
              className={`stop-answer stop-answer-${decision}`}
              disabled={sending}
              onClick={() => answer(decision)}
            >
              {DECISION_LABEL[decision]}
            </button>
          ))}
        </div>
      ) : (
        stop.request && <p className="stop-hint">Answer it in {stop.dev}'s terminal</p>
      )}
      {refusal && (
        <p className="next-action-refused" role="alert">
          {refusal}
        </p>
      )}
    </>
  );
}
