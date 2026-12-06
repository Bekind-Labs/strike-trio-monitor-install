import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { buzz } from "../design/haptics";
import { DRAIN_HOLD_MS } from "../design/motion";
import type { NextAction } from "../monitor/types";
import { DoneStage } from "./DoneMoment";
import { DrainGauge, type DrainColour } from "./DrainGauge";
import { doneText, mergeWords, refusalText, type DrainWords } from "./run-command";
import { RunningLine } from "./RunningLine";
import type { CardColour } from "./TrackCard";
import { useDrain } from "./use-drain";
import { stepsTaken, useGiveWay } from "./use-give-way";
import { usePress, type RunAction } from "./use-press";
import "./HoldToDrain.css";

// Drain to merge on the Flip (#200039655), from the design's "Flip · merge ready" and "Flip · holding to merge"
// boards: the action card is already big, so its button is held directly. Everything to read is at the top; the
// finger holds the button at the bottom and the colour drains down into it. Let go and it fills back.
// canHold: false while nothing can run it (no Mac) or while it is being sent.
// refused: the Mac refused the last try — the card starts full again, ready to be held again.
// words: what the card says — a merge's, or an Accept's (#200039656).
// colour: the Dev's, or reject's Cloud 400 (#200039728). onBack (#200039728): the BACK pill beside the hold button,
// back to the choice between Accept and Reject — absent where there is no choice (a merge, a Chore's report).
type Props = { words: DrainWords; colour: DrainColour; canHold: boolean; refused: boolean; onDrained: () => void; onBack?: () => void };

export const BACK_LABEL = "Back to accept or reject";

const HOLD_SECONDS = (DRAIN_HOLD_MS / 1000).toFixed(1);
const HINT = { start: `Hold the button for ${DRAIN_HOLD_MS / 1000} seconds`, holding: "Keep holding — let go and it fills back" };
const HOLD_KEYS = new Set([" ", "Enter"]);
// What REJECT? can drop, one a step (MonitorScreen.css): the hint, the space between parts, the line under the
// comment, the comment's second line, the comment's label.
const GIVE_WAY_LEVELS = 5;

export function HoldToDrain({ words, colour, canHold, refused, onDrained, onBack }: Props) {
  const titleId = useId();
  // A card with the PM's comment (REJECT?, #200039728) drops what it can, only when it does not fit.
  const room = useGiveWay<HTMLDivElement>(GIVE_WAY_LEVELS, words.comment !== undefined, `${words.comment}\n${words.after}`);
  const { level, holding, hold: drain, release, reset } = useDrain(onDrained);
  // The hold begins with a click under the finger (#200039653).
  const hold = () => {
    if (!canHold) return;
    buzz("click");
    drain();
  };
  useEffect(() => {
    if (refused) reset();
  }, [refused, reset]);

  const started = holding || level > 0;
  const held = `${((level * DRAIN_HOLD_MS) / 1000).toFixed(1)} / ${HOLD_SECONDS} s`;
  const label = holding ? "Holding…" : words.hold;
  // The keyboard holds it too: Space or Enter down, and up to let go.
  const onKeyDown = (event: KeyboardEvent) => {
    if (!HOLD_KEYS.has(event.key) || event.repeat) return;
    event.preventDefault();
    hold();
  };
  const onKeyUp = (event: KeyboardEvent) => HOLD_KEYS.has(event.key) && release();

  return (
    <div className="hold-merge" role="group" aria-labelledby={titleId}>
      <DrainGauge level={level} colour={colour} className="hold-drain">
        {(copy) => (
          <div ref={copy ? undefined : room.ref} className="hold-merge-body" data-give-way={stepsTaken(room.level)}>
            <span className="hold-merge-head">
              <span>{words.who}</span>
              <span className="hold-merge-count">{held}</span>
            </span>
            <span className="hold-merge-hint">{started ? HINT.holding : HINT.start}</span>
            <span id={copy ? undefined : titleId} className="hold-merge-question">
              {words.question}
            </span>
            {words.what && <p className="hold-merge-what">{words.what}</p>}
            {words.checks && <span className="hold-merge-checks">{words.checks}</span>}
            {words.detail && <p className="hold-merge-detail">{words.detail}</p>}
            {words.comment && <p className="hold-merge-comment">{words.comment}</p>}
            {words.after && <span className="hold-merge-checks">{words.after}</span>}
            <div className="hold-merge-row">
              {onBack &&
                (copy ? (
                  <span className="hold-merge-back">Back</span>
                ) : (
                  <button type="button" className="hold-merge-back" aria-label={BACK_LABEL} onClick={onBack}>
                    Back
                  </button>
                ))}
              {copy ? (
                <span className="hold-merge-button">{label}</span>
              ) : (
                <button
                  type="button"
                  className="hold-merge-button"
                  aria-label={words.hold}
                  disabled={!canHold}
                  onPointerDown={hold}
                  onPointerUp={release}
                  onPointerLeave={release}
                  onPointerCancel={release}
                  onKeyDown={onKeyDown}
                  onKeyUp={onKeyUp}
                  onContextMenu={(event) => event.preventDefault()}
                >
                  {label}
                </button>
              )}
            </div>
          </div>
        )}
      </DrainGauge>
    </div>
  );
}

// The bottom half for approve-and-merge (#200039291, #200039655): held until drained, then run on the Mac through the
// same press as every other button. The moment the colour is gone the merge starts and MERGED plays over the drained
// card (#200039657, calm since #200039701); if the Mac refuses it, MERGED stops and the card says why, full again. Once it has played, what
// is running there.
export function MergePanel({ action, colour, onRun }: { action: NextAction; colour: CardColour; onRun?: RunAction }) {
  const { press, confirm } = usePress(action, onRun);
  const [playing, setPlaying] = useState(false);
  const words = mergeWords(action);

  // The colour is gone: one heavy buzz as the merge starts (#200039653).
  async function drained() {
    buzz("heavy");
    setPlaying(true);
    const reply = await confirm();
    if (!reply?.ok) setPlaying(false);
  }

  if (!playing && press.step === "running")
    return (
      <div className={`next-action actions-card actions-card-${colour}`}>
        <RunningLine text={doneText(action)} />
      </div>
    );
  return (
    <div className="next-action actions-card actions-card-drain">
      <DoneStage playing={playing} word={words.done} who={words.who} colour={colour} back onOver={() => setPlaying(false)}>
        <HoldToDrain words={words} colour={colour} canHold={onRun !== undefined && press.step !== "sending"} refused={press.step === "refused"} onDrained={() => void drained()} />
      </DoneStage>
      {press.step === "refused" && (
        <p className="next-action-refused" role="alert">
          {refusalText(press.error, action)}
        </p>
      )}
    </div>
  );
}
