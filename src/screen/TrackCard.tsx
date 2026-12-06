import type { DevSlot } from "../monitor/dev-colors";
import type { NextAction, Stop, Track } from "../monitor/types";
import { CI_FAILED, CI_PASSED } from "../monitor/wire";
import { bigWaitedText, waitedText } from "./waited";
import { isStartTrouble, STEPS, stepsFilled } from "./stage-steps";
import { useChangeTurn } from "./use-change-turn";
import "./TrackCard.css";

// A Dev that stopped with a message waits for me like a permission prompt does (#200039689).
const STOP_STAGE: Record<Stop["kind"], string> = { permission: "Waiting for you", question: "Asking", message: "Waiting for you" };

// A slim row's chip says a next action waits on its Dev (#200039682): the top half never moves to it by itself, so the
// row tells it until I tap.
const NEXT_STAGE = "Next action";

// big: the bottom half is about this Dev (#200039682) — the big card; every other Dev is a slim row.
// stop: the Dev is stopped and waiting (#200039297) — it outranks every other stage while it lasts.
// next: a next action waits on the Dev, told on its slim row.
// onTap: the PM makes this Dev the big one (#200039682). A tap only picks — it never runs anything.
type Props = { track: Track; big: boolean; stop?: Stop; next?: NextAction; onTap?: () => void; now: number };

// A PR's CI that ended (#200039303) is told in the chip, by a mark — no colour of its own, so the card keeps its
// Dev's colour (#200039541). A failed CI is the Dev's to fix, not "needs you".
const STAGE_MARK: Record<string, string> = { [CI_PASSED]: " ✓", [CI_FAILED]: " ✕" };
const stageLabel = (stage: string) => `${stage}${STAGE_MARK[stage] ?? ""}`;

// A stage with a start time shows how long it has lasted: "Preview deploy · 3 min" (#200039304). The time is its own
// part, so a row too narrow for both drops the time and keeps the stage (#200039659).
// A failed start (#200039673) is the one stage told in Peach 700.
// When the stage changes while I watch, its text changes over (#200039572): a new element each time, so it plays again.
function StageChip({ stage, since, now, alert = false }: { stage: string; since?: number; now: number; alert?: boolean }) {
  const turn = useChangeTurn(stage);
  return (
    <span className={alert ? "track-stage track-stage-alert" : "track-stage"}>
      <span key={turn} className={turn > 0 ? "track-stage-name track-stage-name-new" : "track-stage-name"}>
        {stage}
      </span>
      {since !== undefined && <span className="track-stage-time">{` · ${waitedText(since, now)}`}</span>}
    </span>
  );
}

// A working Dev's card is filled with its colour; a Dev with no story, or no colour from the source, is gray (#200039541).
// The bottom half takes the same colour for the Dev it is about (#200039543).
export type CardColour = DevSlot | "idle";
export const cardColourOf = (track: Track | undefined): CardColour => (track?.story && track.color ? track.color : "idle");

// Under the story, how far it has come in seven steps (#200039542). No story, or a stage the bar cannot place:
// no bar. A stop does not move it — the ring says the Dev stopped.
export function StageBar({ stage }: { stage: string }) {
  const filled = stepsFilled(stage);
  if (filled === null) return null;
  return (
    <span
      className="track-steps"
      role="meter"
      aria-label="Stage"
      aria-valuemin={0}
      aria-valuemax={STEPS.length}
      aria-valuenow={filled}
      aria-valuetext={`Step ${filled} of ${STEPS.length}: ${STEPS[filled - 1]}`}
    >
      {STEPS.map((step, place) => (
        <span key={step} className={place < filled ? "track-step track-step-filled" : "track-step"} />
      ))}
    </span>
  );
}

// The big card (#200039682): the name and the stage without its time, the time waited at this stage as a big number —
// read the same as the R1's big tile — the story on up to two lines, and the bar.
function BigBody({ track, stop, now }: { track: Track; stop?: Stop; now: number }) {
  return (
    <>
      <span className="track-head">
        <span className="track-dev">{track.dev}</span>
        {stop ? <StageChip stage={STOP_STAGE[stop.kind]} now={now} /> : <StageChip stage={stageLabel(track.stage)} now={now} alert={isStartTrouble(track.stage)} />}
      </span>
      <span className="track-big-number">{bigWaitedText(stop?.since ?? track.since, now)}</span>
      <span className="track-story">{track.story ? `#${track.story.number} ${track.story.title}` : "—"}</span>
      {track.story && <StageBar stage={track.stage} />}
    </>
  );
}

// A slim row: the name and one "stage · time" chip — a stop, then a next action, then the stage.
function SlimBody({ track, stop, next, now }: { track: Track; stop?: Stop; next?: NextAction; now: number }) {
  const chip = stop ? (
    <StageChip stage={STOP_STAGE[stop.kind]} since={stop.since} now={now} />
  ) : next ? (
    <StageChip stage={NEXT_STAGE} since={next.createdAt} now={now} />
  ) : (
    <StageChip stage={stageLabel(track.stage)} since={track.since} now={now} alert={isStartTrouble(track.stage)} />
  );
  return (
    <span className="track-head">
      <span className="track-dev">{track.dev}</span>
      {chip}
    </span>
  );
}

// A stop that comes while I watch pulses the ring once (#200039572) — one that was there when the panel opened does not.
// Each new stop is a new element, so it pulses once again.
function StopPulse({ stop }: { stop?: Stop }) {
  const turn = useChangeTurn(stop && String(stop.since));
  return stop && turn > 0 ? <span key={turn} className="track-stop-pulse" aria-hidden="true" /> : null;
}

export function TrackCard({ track, big, stop, next, onTap, now }: Props) {
  const classes = ["track-card", `track-card-${cardColourOf(track)}`, big ? "track-card-big" : "track-card-slim", stop && "track-card-stopped"].filter(Boolean).join(" ");
  return (
    <li className={classes}>
      <button className="track-tap" type="button" onClick={onTap}>
        {big ? <BigBody track={track} stop={stop} now={now} /> : <SlimBody track={track} stop={stop} next={next} now={now} />}
      </button>
      <StopPulse stop={stop} />
    </li>
  );
}
