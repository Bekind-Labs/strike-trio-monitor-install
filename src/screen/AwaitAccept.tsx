import { useId, useState } from "react";
import { buzz } from "../design/haptics";
import { openHereOn, type AcceptWait, type OpenHere } from "./accept-waits";
import { DoneStage } from "./DoneMoment";
import { HoldToDrain } from "./HoldToDrain";
import type { ActionResponse } from "../monitor/wire";
import { acceptRefusalText, acceptWords, CHOOSE_HINT, CHOOSE_QUESTION, chooseWords, rejectedText, rejectedWho, rejectRefusalText, rejectWords } from "./run-command";
import type { CardColour } from "./TrackCard";
import { useAccept, useReject, type AcceptStory, type RejectStory } from "./use-accept";
import "./AwaitAccept.css";

// A merged story waiting for my Accept (#200039654): one line, with the link that opens that story's acceptance on
// the line itself, so it is clear whose it opens. The link opens in the phone's browser so the panel stays where it
// was — like "Open preview" (#200039313). The line is never a button: ACCEPT is offered on its own card (#200039656).
// Only inside its own Dev's panel: never under another Dev's action (#200039681).
// onOpenHere (#200039691): opens acceptance in place instead of following the link — the demo's own acceptance step.
function AwaitAccept({ wait, onOpenHere }: { wait: AcceptWait; onOpenHere?: OpenHere }) {
  return (
    <p className="await-accept">
      <span className="await-accept-text">{wait.text}</span>
      {wait.url && (
        <a className="await-accept-link" href={wait.url} target="_blank" rel="noopener noreferrer" onClick={openHereOn(wait, onOpenHere)}>
          Open acceptance
        </a>
      )}
    </p>
  );
}

// Accept or reject? (#200039728, FlipChoose and FlipChooseMac): a story ready to accept is chosen with a tap — REJECT
// the outline pill, ACCEPT the filled one, the same size, nothing picked — and signed on the next screen by the drain.
type Choice = "choose" | "accept" | "reject";

function ChooseCard({ wait, colour, canReject, onChoose }: { wait: AcceptWait; colour: CardColour; canReject: boolean; onChoose: (choice: Choice) => void }) {
  const titleId = useId();
  const words = chooseWords(wait);
  return (
    <div className={`accept-panel accept-choose actions-card actions-card-${colour}`} role="group" aria-labelledby={titleId}>
      <span className="next-action-to">{`${wait.product} · ${words.who}`}</span>
      <p id={titleId} className="next-action-text">
        {CHOOSE_QUESTION}
      </p>
      <p className="next-action-detail">{words.what}</p>
      <span className="next-action-to">{words.checks}</span>
      <div className="next-action-buttons accept-choose-buttons">
        <button type="button" className="next-action-button choose-reject" disabled={!canReject} onClick={() => onChoose("reject")}>
          Reject
        </button>
        <button type="button" className="next-action-button choose-accept" onClick={() => onChoose("accept")}>
          Accept
        </button>
      </div>
      <span className="next-action-to accept-choose-hint">{CHOOSE_HINT}</span>
    </div>
  );
}

// A Dev whose story waits for my Accept (#200039654, #200039448): its line and link in the bottom half's main place,
// in the Dev's colour. Who else waits is told by the cards and the product dots, not a count (#200039659).
// Once Tracker Boot says Delivered and acceptance was opened (#200039656), the card is held to accept instead, as a
// merge is (#200039655): drained, the Mac accepts it and ACCEPTED plays over the drained card; if the Mac refuses,
// ACCEPTED stops and the card says why, full again.
// Before the drain, a story that can be rejected asks Accept or reject? (#200039728); a Chore's report cannot be, so it
// goes straight to ACCEPT?. REJECT? drains Cloud 400 and shows the PM's comment; drained, the Mac rejects it and
// REJECTED plays with a redo arrow, after which the panel says the Dev starts again.
// onReject: the Mac's Reject — absent, REJECT stays off.
type PanelProps = { wait: AcceptWait; colour: CardColour; onAccept?: AcceptStory; onReject?: RejectStory; onOpenHere?: OpenHere; now: number };

export function AcceptPanel({ wait, colour, onAccept, onReject, onOpenHere, now }: PanelProps) {
  const { run, accept } = useAccept(onAccept);
  const rejecting = useReject(onReject);
  const [playing, setPlaying] = useState(false);
  const [choice, setChoice] = useState<Choice>(wait.report ? "accept" : "choose");
  const back = wait.report ? undefined : () => setChoice("choose");
  const words = acceptWords(wait);

  // The colour is gone: one heavy buzz as the Accept or the Reject goes to the Mac.
  async function drained(send: (wait: AcceptWait) => Promise<ActionResponse | undefined>) {
    buzz("heavy");
    setPlaying(true);
    const reply = await send(wait);
    if (!reply?.ok) setPlaying(false);
  }

  const accepted = run.step === "accepted" || wait.state === "accepted";
  if (!playing && accepted)
    return (
      <div className={`accept-panel actions-card actions-card-${colour}`}>
        <p className="await-accept" role="status">
          <span className="await-accept-text">{`Accepted ${words.who} — done in Tracker Boot`}</span>
        </p>
      </div>
    );
  if (!playing && rejecting.run.step === "rejected")
    return (
      <div className={`accept-panel actions-card actions-card-${colour}`}>
        <p className="await-accept" role="status">
          <span className="await-accept-text">{rejectedText(wait)}</span>
        </p>
      </div>
    );
  if (wait.state !== "ready" && !playing)
    return (
      <div className={`accept-panel actions-card actions-card-${colour}`}>
        <AwaitAccept wait={wait} onOpenHere={onOpenHere} />
      </div>
    );
  if (choice === "choose") return <ChooseCard wait={wait} colour={colour} canReject={onReject !== undefined} onChoose={setChoice} />;
  if (choice === "reject") {
    const said = rejectWords(wait, now, "flip");
    return (
      <div className="next-action actions-card actions-card-drain">
        <DoneStage playing={playing} word={said.done} who={rejectedWho(wait.dev)} colour="reject" mark="redo" onOver={() => setPlaying(false)}>
          <HoldToDrain words={said} colour="reject" canHold={onReject !== undefined && rejecting.run.step !== "sending"} refused={rejecting.run.step === "refused"} onDrained={() => void drained(rejecting.reject)} onBack={back} />
        </DoneStage>
        {rejecting.run.step === "refused" && (
          <p className="next-action-refused" role="alert">
            {rejectRefusalText(rejecting.run.error)}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="next-action actions-card actions-card-drain">
      <DoneStage playing={playing} word={words.done} who={words.who} colour={colour} onOver={() => setPlaying(false)}>
        <HoldToDrain words={words} colour={colour} canHold={onAccept !== undefined && run.step !== "sending"} refused={run.step === "refused"} onDrained={() => void drained(accept)} onBack={back} />
      </DoneStage>
      {run.step === "refused" && (
        <p className="next-action-refused" role="alert">
          {acceptRefusalText(run.error)}
        </p>
      )}
    </div>
  );
}
