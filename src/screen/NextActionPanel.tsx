import { useState } from "react";
import { buzz } from "../design/haptics";
import type { NextAction } from "../monitor/types";
import { ConfirmDecline } from "./ConfirmDecline";
import { ConfirmRun } from "./ConfirmRun";
import { canRun, declineButtonLabel, doneText, isDecline, isMerge, isOnePress, isPrButton, isReady, lockText, PR_BUTTON_LABEL, queuedText, refusalText, reviewOf, targetOf } from "./run-command";
import { RunningLine } from "./RunningLine";
import { MergePanel } from "./HoldToDrain";
import { usePress, type RunAction } from "./use-press";
import { isPreviewOpened, markOpened, openedKeyOf } from "./preview-opened";
import type { CardColour } from "./TrackCard";
import { useClock } from "./use-clock";
import { waitedText } from "./waited";
import "./NextActionPanel.css";

export function setAgoText(createdAt: number, now: number): string {
  const waited = waitedText(createdAt, now);
  return `Set by PM session · ${waited === "just now" ? waited : `${waited} ago`}`;
}

function buttonLabel(action: NextAction): string {
  switch (action.kind) {
    case "command":
      return isDecline(action) ? declineButtonLabel(action) : isPrButton(action) ? PR_BUTTON_LABEL : `Run ${action.command}`;
    case "say":
      return `Send “${action.say}”`;
    case "answer":
      return `Send “${replyStart(action.answer)}”`;
    case "permission":
      return action.decision === "allow" ? "Allow" : "Deny";
  }
}

// A reply names itself on its button (#200039301); a long one only by its start, so the button stays one line
// below the scrolling text, where the whole reply is read (#200039394, #200039400).
const REPLY_ON_BUTTON = 40;
const replyStart = (answer: string) => (answer.length > REPLY_ON_BUTTON ? `${answer.slice(0, REPLY_ON_BUTTON - 1).trimEnd()}…` : answer);

// What the button would send that its label does not show.
function detail(action: NextAction): string | null {
  if (action.kind === "answer") return replyStart(action.answer) === action.answer ? null : `“${action.answer}”`;
  if (action.kind === "permission") return action.reason ?? null;
  return null;
}

// A next action a PM session set (#200039288): who it is for, then the button. approve-and-merge, ready
// (#200039291, #200039293), decline (#200039292), the fixed sentences (#200039290) and the PM session's reply to a
// Dev's question (#200039301) can be pressed.
// queued: the Mac holds this action's sentence until its Dev is at the input prompt (#200039724) — said in place of the
// button, as it is right after a press the Mac held.
// onRun is absent when nothing can run an action (a source without a Mac).
// colour: the colour of its Dev's card — the whole panel is one big card in it (#200039543).
// Who else waits is told by the cards and the product dots, not a "+N more waiting" line (#200039659).
// onStarted: the Mac opened this ready (#200039685) — the screen keeps saying so after it leaves the pending list.
// inStop: under a Dev's message on its stop card (#200039730) — no card of its own, and no label or text: the stop says
// who it is for, and the message is what it answers.
type Props = { action: NextAction; colour: CardColour; queued: boolean; now: () => number; onRun?: RunAction; onStarted?: (action: NextAction) => void; inStop?: boolean };

// The PR action waits for its Dev's preview (#200039563): opening it from here is remembered for that push.
function usePreviewOpened(action: NextAction) {
  const key = openedKeyOf(action);
  const [, opened] = useState(0);
  return {
    previewOpened: isPreviewOpened(action),
    openPreview: () => {
      if (key === null) return;
      markOpened(key);
      opened((count) => count + 1);
    },
  };
}

// approve-and-merge is held, not confirmed (#200039655): its own panel. Everything else presses and confirms here.
export function NextActionPanel(props: Props) {
  return isMerge(props.action) ? <MergePanel action={props.action} colour={props.colour} onRun={props.onRun} /> : <ActionPanel {...props} />;
}

function ActionPanel({ action, colour, queued, now, onRun, onStarted, inStop = false }: Props) {
  const time = useClock(now);
  const more = detail(action);
  const { press, ask, cancel, confirm } = usePress(action, onRun);
  const { previewOpened, openPreview } = usePreviewOpened(action);
  // A ready leaves its confirmation the moment it is confirmed (#200039685): nothing is left to press while it runs.
  const starting = isReady(action) && (press.step === "sending" || press.step === "running");
  const asking = press.step === "confirming" || (press.step === "sending" && !isOnePress(action) && !starting);
  const locked = lockText(action, previewOpened);
  const waiting = queued || press.step === "queued";
  const preview = press.step !== "running" ? action.preview : undefined;
  const review = asking ? reviewOf(action) : null;
  // A tap lands with a tick; a confirm that runs with a heavy buzz (#200039653).
  const tap = () => {
    buzz("tick");
    ask();
  };
  const run = () => {
    buzz("heavy");
    void confirm().then((reply) => {
      if (reply?.ok && isReady(action)) onStarted?.(action);
    });
  };

  const setLine = <p className="next-action-set">{setAgoText(action.createdAt, time)}</p>;

  return (
    <div className={inStop ? "next-action next-action-in-stop" : `next-action actions-card actions-card-${colour}`}>
      {/* Who it is for, said once as a label (#200039659). */}
      {!inStop && <p className="next-action-to">{targetOf(action)}</p>}
      {/* Only the text scrolls, between who it is for and the button (#200039400). A confirmation takes its place
          while it is asked (#200039659), as a decline's review body does while it is read (#200039292). */}
      {!asking &&
        (inStop ? (
          setLine
        ) : (
          <div className="actions-scroll">
            {more && <p className="next-action-detail">{more}</p>}
            <p className="next-action-text">{action.text}</p>
            {setLine}
          </div>
        ))}
      {review ? (
        <ConfirmDecline action={action} review={review} sending={press.step === "sending"} onCancel={cancel} onSubmit={run} />
      ) : asking ? (
        <ConfirmRun action={action} sending={press.step === "sending"} onCancel={cancel} onConfirm={run} />
      ) : starting || press.step === "running" ? (
        <RunningLine text={doneText(action)} progress={starting} />
      ) : waiting ? (
        <RunningLine text={queuedText(action)} progress={false} />
      ) : (
        // Side by side with "Open preview" when there is one (#200039659). It opens in the phone's browser, so the
        // panel stays where it was; the step before the button (#200039313, #200039563). Once opened it says so
        // (#200039697), so I know the press registered. A sent sentence stays pressed until the Mac answers (#200039572).
        <div className="next-action-buttons">
          {preview && (
            <a className="preview-link" href={preview.url} target="_blank" rel="noopener noreferrer" onClick={openPreview}>
              {previewOpened ? "✓ Preview opened" : "Open preview"}
            </a>
          )}
          <button className="next-action-button" type="button" disabled={!onRun || !canRun(action, previewOpened) || press.step === "sending"} data-pressed={press.step === "sending" || undefined} onClick={tap}>
            {buttonLabel(action)}
          </button>
        </div>
      )}
      {locked && press.step !== "refused" && <p className="next-action-locked">{locked}</p>}
      {press.step === "refused" && (
        <p className="next-action-refused" role="alert">
          {refusalText(press.error, action)}
        </p>
      )}
    </div>
  );
}
