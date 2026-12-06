import type { ReactNode } from "react";
import type { PermissionDecision, Stop, StopRequest } from "../monitor/types";
import type { ActionResponse } from "../monitor/wire";
import { PermissionAnswer } from "./PermissionAnswer";
import { QuestionAnswer } from "./QuestionAnswer";
import type { CardColour } from "./TrackCard";
import "./StopPanel.css";

// A Dev stopped and waiting for the PM (#200039297): who, and whether it is a permission prompt or a
// question — said once in the label, with the tool for a permission (#200039696). A permission shows the exact command, or the file and how it changes (#200039298), when the hook
// kept it — otherwise only the tool. Under it, where to ask for advice: the PM session (#200039299).
// A permission prompt is answered from here with the PM session's advice next to it (#200039300). others: how
// many more Devs are stopped; tapping the count shows the next one, as for next actions (#200039294). A question
// is answered by picking an option (#200039396) — the question and its options scroll, as a request does.
// colour: the colour of the stopped Dev's card, for its "Allow once" pill — the card itself is the stopped one (#200039543).
type Props = {
  stop: Stop;
  colour: CardColour;
  others: number;
  onShowNext: () => void;
  onAnswer?: (id: string, decision: PermissionDecision) => Promise<ActionResponse>;
  onPick?: (id: string, option: number) => Promise<ActionResponse>;
  onAnswered: (note: string) => void;
  now: () => number;
  // The PM session's next action for a Dev that stopped with a message (#200039730), shown under what it said.
  answer?: ReactNode;
};

// The command or file exactly as the Dev's terminal shows it — plain code on the card, no inset box (#200039696).
function Request({ request, dev }: { request: StopRequest; dev: string }) {
  return (
    <>
      <code className="stop-request">{request.kind === "run" ? request.command : request.path}</code>
      {request.kind === "run" && request.more ? (
        <p className="stop-more">
          …and {request.more.toLocaleString("en-US")} more characters — see {dev}'s terminal
        </p>
      ) : null}
    </>
  );
}

// A Dev that ended its turn with a message that is not a report (#200039689): what it said scrolls, and it is
// answered in the PM session — the PM session's answer comes back as its next action, pressed under the message
// (#200039730). Until it does, the hint says where to ask.
function MessageStop({ stop, answer }: { stop: Stop; answer?: ReactNode }) {
  return (
    <>
      <div className="actions-scroll">
        <p className="stop-message">{stop.message ?? ""}</p>
        {stop.more ? (
          <p className="stop-more">
            …and {stop.more.toLocaleString("en-US")} more characters — see {stop.dev}'s terminal
          </p>
        ) : null}
      </div>
      {answer ?? <p className="stop-hint">Say “확인” in PM session for advice</p>}
    </>
  );
}

const STOP_KIND: Record<Stop["kind"], string> = { permission: "Permission", question: "Question", message: "Message" };

// Who and what in one quiet label (#200039696): MON · LUMI · PERMISSION · BASH — the tool only for a permission.
function labelOf(stop: Stop): string {
  const parts = [stop.product, stop.dev, STOP_KIND[stop.kind]];
  if (stop.kind === "permission" && stop.tool) parts.push(stop.tool);
  return parts.join(" · ");
}

export function StopPanel({ stop, colour, others, onShowNext, onAnswer, onPick, onAnswered, now, answer }: Props) {
  return (
    <div className={`stop actions-card actions-card-stopped actions-card-${colour}`}>
      <p className="stop-label">{labelOf(stop)}</p>
      {stop.kind === "message" ? (
        <MessageStop stop={stop} answer={answer} />
      ) : stop.kind === "permission" ? (
        <>
          {/* Only the request scrolls, between who asks and "+N more" (#200039400). */}
          <div className="actions-scroll">
            {stop.request ? <Request request={stop.request} dev={stop.dev} /> : <p className="stop-why">See {stop.dev}'s terminal for the request</p>}
          </div>
          <PermissionAnswer stop={stop} onAnswer={onAnswer} onAnswered={onAnswered} now={now} />
        </>
      ) : (
        <QuestionAnswer stop={stop} onPick={onPick} onAnswered={onAnswered} now={now} />
      )}
      {others > 0 && (
        <button className="more-button" type="button" onClick={onShowNext}>
          +{others} more
        </button>
      )}
    </div>
  );
}
