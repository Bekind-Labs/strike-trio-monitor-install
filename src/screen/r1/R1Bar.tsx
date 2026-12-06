import type { NextAction, PermissionDecision, PreviewLink, Stop } from "../../monitor/types";
import type { ActionResponse } from "../../monitor/wire";
import { openHereOn, type AcceptWait, type OpenHere } from "../accept-waits";
import { acceptRefusalText, rejectRefusalText, canRun, DECISION_LABEL, doneText, isMerge, lockText, queuedText, refusalText } from "../run-command";
import type { useAccept, useReject } from "../use-accept";
import type { CardColour } from "../TrackCard";
import { useStopAnswer } from "../use-stop-answer";
import { actionName, ASK_WORDS, type AskKind } from "./r1-words";
import type { useR1Run } from "./use-r1-run";

// The R1's one bar at the bottom (#200039622), tapped (#200039624): the R1's side button is Android's power key and
// never reaches the page. White = a tap does something; dark = it does not.

const Bar = ({ kind, children }: { kind: string; children: React.ReactNode }) => (
  <section className={`r1-bar r1-bar-${kind}`} aria-label="Next action">
    {children}
  </section>
);

const Tap = ({ onTap, disabled, children }: { onTap: () => void; disabled?: boolean; children: React.ReactNode }) => (
  <button className="r1-tap" type="button" onClick={onTap} disabled={disabled}>
    {children}
  </button>
);

type NextProps = {
  action: NextAction;
  asking: AskKind | null;
  queued: boolean;
  previewOpened: boolean;
  onOpenPreview: () => void;
  canPress: boolean;
  run: ReturnType<ReturnType<typeof useR1Run>["runOf"]>;
  onTap: () => void;
};

// A next action: run on one tap, a decline asked once more with the bar in the same place, a merge opening its drain
// card (#200039655). It is locked, dark, for the phone's reasons ("PR해" before its preview, no review body). A sentence the
// Mac holds until its Dev is at the input prompt says so, dark (#200039724).
export function NextBar({ action, asking, queued, previewOpened: opened, onOpenPreview, canPress, run, onTap }: NextProps) {
  if (run?.step === "running") return <Bar kind="empty">{doneText(action)}</Bar>;
  if (queued || run?.step === "queued") return <Bar kind="empty">{queuedText(action)}</Bar>;
  if (action.kind === "say" && action.preview && !opened) return <PreviewBar preview={action.preview} text={lockText(action, opened)!} onOpen={onOpenPreview} />;
  if (!canPress || !canRun(action, opened)) return <Bar kind="locked">{lockText(action, opened) ?? actionName(action)}</Bar>;
  const sending = run?.step === "sending";
  return (
    <Bar kind="next">
      {run?.step === "refused" ? (
        <Tap onTap={onTap} disabled={sending}>
          <span className="r1-tap-refused" role="alert">
            {refusalText(run.error, action)}
          </span>
        </Tap>
      ) : (
        <Tap onTap={onTap} disabled={sending}>
          <span>{asking ? "Tap again" : actionName(action)}</span>
          <span className="r1-tap-hint">{tapHint(action, asking)}</span>
        </Tap>
      )}
    </Bar>
  );
}

// What the tap does, on the bar's right: a decline's second tap, a merge's card, a sentence sent (#200039698).
function tapHint(action: NextAction, asking: AskKind | null): string {
  if (asking) return ASK_WORDS[asking].verb;
  if (isMerge(action)) return "Tap to start";
  return action.kind === "say" ? "Tap to send" : "Tap";
}

// "PR해" waits for its preview (#200039563): the R1 opens it itself (#200039666), in the panel's own tab, so back
// returns to the panel. Through the runner's link where there is one, which counts it opened on every device.
function PreviewBar({ preview, text, onOpen }: { preview: PreviewLink; text: string; onOpen: () => void }) {
  return (
    <Bar kind="next">
      <a className="r1-tap" href={preview.open ?? preview.url} onClick={onOpen}>
        <span>{text}</span>
        <span className="r1-tap-hint">Tap</span>
      </a>
    </Bar>
  );
}

type StopProps = {
  stop: Stop;
  colour: CardColour;
  onAnswer?: (id: string, decision: PermissionDecision) => Promise<ActionResponse>;
};

const noNote = () => {};

// A permission: Allow once in the Dev's colour, Deny outlined, sent at once as on the phone (#200039300) — only
// when the phone could answer this very stop; otherwise the terminal answers it. A question is the PM session's.
export function StopBar({ stop, colour, onAnswer }: StopProps) {
  const { sending, refusal, send } = useStopAnswer(stop, noNote);
  if (stop.kind !== "permission") return <Bar kind="empty">Ask the PM session</Bar>;
  const canAnswer = stop.answerable === true && stop.request !== undefined && stop.id !== undefined && onAnswer !== undefined;
  if (!canAnswer) return <Bar kind="empty">Answer it in {stop.dev}'s terminal</Bar>;
  const answer = (decision: PermissionDecision) => void send(() => onAnswer(stop.id!, decision), "");
  return (
    <>
      {refusal && (
        <p className="r1-refusal" role="alert">
          {refusal}
        </p>
      )}
      <Bar kind="stop">
        <button type="button" className={`r1-allow r1-allow-${colour}`} disabled={sending} onClick={() => answer("allow")}>
          {DECISION_LABEL.allow}
        </button>
        <button type="button" className="r1-deny" disabled={sending} onClick={() => answer("deny")}>
          {DECISION_LABEL.deny}
        </button>
      </Bar>
    </>
  );
}

// While the PM session is not listening, nothing may be shown although work waits (#200039658): the bar says why.
export const NothingBar = ({ deaf }: { deaf: boolean }) => <Bar kind="empty">{deaf ? "PM not listening" : "Nothing to do"}</Bar>;

// A story on acceptance (#200039656): OPEN ACCEPTANCE through the runner's link, in the panel's own tab so back
// returns to the panel — then, once Tracker Boot says Delivered and acceptance was opened, ACCEPT opens the drain
// card. run: the R1's last Accept.
// onOpenHere (#200039691): the demo opens its acceptance in place, staying on the scene.
type AcceptProps = { wait: AcceptWait; run: ReturnType<typeof useAccept>["run"]; canPress: boolean; onTap: () => void; onOpenHere?: OpenHere };

export function AcceptBar({ wait, run, canPress, onTap, onOpenHere }: AcceptProps) {
  if (wait.state === "accepted") return <Bar kind="empty">Accepted — done in Tracker Boot</Bar>;
  if (wait.state === "ready") {
    if (!canPress) return <Bar kind="locked">Accept in the PM session</Bar>;
    return (
      <Bar kind="next">
        <Tap onTap={onTap} disabled={run.step === "sending"}>
          {run.step === "refused" ? (
            <span className="r1-tap-refused" role="alert">
              {acceptRefusalText(run.error)}
            </span>
          ) : (
            <>
              <span>Accept</span>
              <span className="r1-tap-hint">Tap to start</span>
            </>
          )}
        </Tap>
      </Bar>
    );
  }
  if (wait.url)
    return (
      <Bar kind="next">
        <a className="r1-tap" href={wait.url} onClick={openHereOn(wait, onOpenHere)}>
          <span>Open acceptance</span>
          <span className="r1-tap-hint">Tap</span>
        </a>
      </Bar>
    );
  return <Bar kind="locked">{wait.deploying ? "Acceptance is deploying" : "Accept in the PM session"}</Bar>;
}

// Accept or reject? on the R1 (#200039728, R1Choose): two Cloud 800 tiles in the bar's place, the same size — the word
// REJECT in Peach 700, ACCEPT in Mint. A tap opens that one's drain card; the wheel only ever signs. A refusal is said
// on the tile it came from, which can be tapped again.
type ChooseProps = {
  wait: AcceptWait;
  acceptRun: ReturnType<typeof useAccept>["run"];
  rejectRun: ReturnType<typeof useReject>["run"];
  canReject: boolean;
  onAccept: () => void;
  onReject: () => void;
};

export function ChooseBar({ wait, acceptRun, rejectRun, canReject, onAccept, onReject }: ChooseProps) {
  if (rejectRun.step === "rejected") return <Bar kind="empty">{`Rejected — ${wait.dev} starts again`}</Bar>;
  return (
    <section className="r1-bar r1-bar-choose" aria-label="Next action">
      <button type="button" className="r1-choose" aria-label="Reject" onClick={onReject} disabled={!canReject || rejectRun.step === "sending"}>
        {rejectRun.step === "refused" ? (
          <span className="r1-tap-refused" role="alert">
            {rejectRefusalText(rejectRun.error)}
          </span>
        ) : (
          <>
            <span className="r1-choose-reject">Reject</span>
            <span className="r1-tap-hint">Tap</span>
          </>
        )}
      </button>
      <button type="button" className="r1-choose" aria-label="Accept" onClick={onAccept} disabled={acceptRun.step === "sending"}>
        {acceptRun.step === "refused" ? (
          <span className="r1-tap-refused" role="alert">
            {acceptRefusalText(acceptRun.error)}
          </span>
        ) : (
          <>
            <span className="r1-choose-accept">Accept</span>
            <span className="r1-tap-hint">Tap</span>
          </>
        )}
      </button>
    </section>
  );
}
