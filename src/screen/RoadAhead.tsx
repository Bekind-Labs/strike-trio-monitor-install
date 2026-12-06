import type { Track } from "../monitor/types";
import { nextForYouText, roadOf, type RoadStep } from "./stage-steps";
import type { CardColour } from "./TrackCard";
import "./RoadAhead.css";

// When nothing waits on the shown Dev (#200039695): whose story it is and that nothing waits, as two labels; its seven
// steps — a done step quiet, the step it is on in its colour with "Now", the steps to come outlined, and "You · …" on
// the three where I act; under them, one line on what comes to me next.
// The runner gives a time for the stage the Dev is on only, so no step shows a time of its own.
// track: the shown Dev, with a story whose stage the road can place (see hasRoad).
type Props = { track: Track & { story: NonNullable<Track["story"]> }; colour: CardColour };

export const hasRoad = (track: Track | undefined): track is Props["track"] => !!track?.story && roadOf(track.stage) !== null;

function Step({ step }: { step: RoadStep }) {
  return (
    <li className={`road-step road-step-${step.state}`} aria-current={step.state === "now" ? "step" : undefined}>
      <span className="road-step-dot" aria-hidden="true" />
      <span className="road-step-name">{step.name}</span>
      {step.state === "now" ? <span className="road-step-tag">Now</span> : step.you && <span className="road-step-tag road-step-you">{step.you}</span>}
    </li>
  );
}

export function RoadAhead({ track, colour }: Props) {
  return (
    <div className="road">
      <div className="road-head">
        <span className="actions-empty-who">{`${track.product} · ${track.dev} · #${track.story.number}`}</span>
        <span className="road-nothing">Nothing to do</span>
      </div>
      <ol className={`road-steps road-${colour}`} aria-label={`${track.dev}’s story, step by step`}>
        {roadOf(track.stage)!.map((step) => (
          <Step key={step.name} step={step} />
        ))}
      </ol>
      <p className="road-next">{nextForYouText(track.stage, track.dev, track.readyStopped)}</p>
    </div>
  );
}
