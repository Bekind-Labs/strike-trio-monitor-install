import { useId } from "react";
import { prefersReducedMotion } from "../../animate/preferences";
import type { Stir } from "../../animate/water";
import { DRAIN_NOTCHES } from "../../design/motion";
import { DoneStage, type DoneMark } from "../DoneMoment";
import { DrainGauge, type DrainColour } from "../DrainGauge";
import type { DrainWords } from "../run-command";
import { DRAIN_HINT } from "./r1-words";
import { clockText } from "../waited";
import { tapped } from "./tapped";

// The R1's merge card (#200039655), from the design's "R1 · merge: colour drains as the wheel turns" board: the dark
// strip on top backs out; below it the card, everything to read at its top.
// level counts the notches turned; drawn is where the colour is drawn, gliding after them (#200039672).
// words: a merge's or an Accept's (#200039656); dev and since: whose it is and since when, on the strip.
// backText: what the strip says — a Reject's goes back to the choice (#200039728).
// stir (#200039983): what moved the colour last — the colour is water, its surface kicked by each notch and swung by a
// refill; reduced motion keeps the straight cut.
type Props = { words: DrainWords; dev: string; since: number; colour: DrainColour; level: number; drawn: number; stir: Stir; now: number; onBackOut: () => void; backText?: string };

export function R1DrainCard({ words, dev, since, colour, level, drawn, stir, now, onBackOut, backText = "Tap to back out" }: Props) {
  const titleId = useId();
  const turned = Math.round(level * DRAIN_NOTCHES);
  const water = prefersReducedMotion() ? undefined : { drawn, stir };
  return (
    <>
      <button type="button" className="r1-back-out" onClick={tapped(onBackOut)}>
        <span className="r1-back-out-who">{`${dev} · ${clockText(since, now)}`}</span>
        <span className="r1-label">{backText}</span>
      </button>
      <section className="r1-merge" role="alertdialog" aria-labelledby={titleId}>
        <DrainGauge level={drawn} colour={colour} className="r1-drain" water={water}>
          {(copy) => (
            <div className="r1-merge-body">
              <span className="r1-tile-head">
                <span className="r1-label">{words.who}</span>
                <span className="r1-label r1-count">{`${turned} / ${DRAIN_NOTCHES}`}</span>
              </span>
              <span className="r1-label">{turned === 0 ? DRAIN_HINT.start : DRAIN_HINT.turning}</span>
              <span id={copy ? undefined : titleId} className="r1-ask-question">
                {words.question}
              </span>
              {words.what && <p className="r1-ask-what">{words.what}</p>}
              {words.checks && <span className="r1-label">{words.checks}</span>}
              {words.detail && <p className="r1-ask-detail">{words.detail}</p>}
              {words.comment && <p className="r1-ask-comment">{words.comment}</p>}
              {words.after && <span className="r1-label">{words.after}</span>}
            </div>
          )}
        </DrainGauge>
      </section>
    </>
  );
}

// The drain card with its done moment (#200039657): it takes the screen under the header, with no bar — the strip on
// top is the way out. Drained, the done word plays over it once the colour has flowed out (#200039672), the drained
// card and its strip still there to fade out as one piece (#200039701). drain: the open card's state from useDrainCard — done once drained.
type Drain = { merged: unknown; poured: boolean; level: number; drawn: number; stir: Stir; over: () => void; close: () => void };
// doneWho and mark: REJECTED says who starts again, with a redo arrow (#200039728).
// backLine (#200039698, R1Merged): a merge counts down to the panel's return on its own line.
type StageProps = Omit<Props, "level" | "drawn" | "stir" | "onBackOut"> & { drain: Drain; doneWho?: string; mark?: DoneMark; backLine?: boolean };

export function R1DrainStage({ words, colour, drain, doneWho, mark, backLine, ...card }: StageProps) {
  const done = drain.merged !== null;
  return (
    <DoneStage className="r1-merge-stage" playing={done && drain.poured} word={words.done} who={doneWho ?? words.who} colour={colour} mark={mark} backLine={backLine} onOver={drain.over}>
      <R1DrainCard words={words} colour={colour} level={done ? 1 : drain.level} drawn={drain.drawn} stir={drain.stir} onBackOut={drain.close} {...card} />
    </DoneStage>
  );
}
