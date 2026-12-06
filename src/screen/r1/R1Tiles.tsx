import type { NextAction, Stop, Track } from "../../monitor/types";
import { cardColourOf, StageBar } from "../TrackCard";
import { themeOf } from "../../monitor/dev-colors";
import { isStartTrouble } from "../stage-steps";
import { PREVIEW_OPENED, shortWaited, YOUR_TURN } from "./r1-words";
import { bigWaitedText, chipClockText, clockText } from "../waited";
import { CHOOSE_QUESTION } from "../run-command";

// The R1's tiles (#200039622): the big tile for the Dev shown — working, or stopped — and a small tile per other Dev.

const STOP_KIND: Record<Stop["kind"], string> = {
  permission: "Permission",
  question: "Question",
  message: "Message",
};

// choosing (#200039728, R1Choose): the story waits for Accept or reject — the head asks it, and says acceptance was opened.
// A sentence to send (#200039698, R1SayLocked / R1SayOpen): the head says it is the PM's turn, the stage on the right —
// "✓ Preview" once its preview was opened — and the body says the action instead of the story.
function WorkingTile({
  track,
  next,
  now,
  choosing,
  previewOpened,
}: {
  track: Track;
  next?: NextAction;
  now: number;
  choosing?: boolean;
  previewOpened?: boolean;
}) {
  const saying = next?.kind === "say";
  return (
    <section
      className={`r1-tile r1-tile-${cardColourOf(track)}`}
      data-theme={themeOf(track.theme)}
      role="group"
      aria-label={`Shown: ${track.dev}`}
    >
      {choosing ? (
        <span className="r1-tile-head">
          <span className="r1-label">{`${track.dev} · ${CHOOSE_QUESTION}`}</span>
          {track.acceptanceOpened && <span className="r1-label">Opened ✓</span>}
        </span>
      ) : saying ? (
        <span className="r1-tile-head">
          <span className="r1-label">{`${track.dev} · ${YOUR_TURN}`}</span>
          <span className="r1-label">{previewOpened ? PREVIEW_OPENED : track.stage}</span>
        </span>
      ) : (
        <span className="r1-tile-head">
          <span
            className={
              isStartTrouble(track.stage)
                ? "r1-label r1-label-alert"
                : "r1-label"
            }
          >
            {`${track.dev} · ${track.stage}`}
            {/* "ACCEPTANCE OPENED ✓" does not fit beside the stage at 404px: the check says it (#200039656). */}
            {track.acceptanceOpened && (
              <span role="img" aria-label="acceptance opened">
                {" ✓"}
              </span>
            )}
          </span>
          {next?.pr != null && <span className="r1-label">PR #{next.pr}</span>}
        </span>
      )}
      <span className="r1-big-number">{bigWaitedText(track.since, now)}</span>
      <p className="r1-story">
        {saying
          ? next.text
          : track.story
            ? `#${track.story.number} ${track.story.title}`
            : "No story"}
      </p>
      {track.story && <StageBar stage={track.stage} />}
    </section>
  );
}

// What a stopped permission waits on: the command or the file (a question is QuestionLines).
function stopWhat(stop: Stop): string | null {
  if (!stop.request) return null;
  return stop.request.kind === "run" ? stop.request.command : stop.request.path;
}

// The PM session's advice on a permission (a question's pick is its option bar, QuestionOptions).
function adviceOf(stop: Stop): string | null {
  if (!stop.advice) return null;
  return `PM: ${stop.advice.decision}${stop.advice.reason ? ` — ${stop.advice.reason}` : ""}`;
}

// A question (#200039698, R1Ask): the chip says how long it has stopped, with no big number; the question under its
// label, then the PM session's reason. Its options are bars under the tile (QuestionOptions).
function QuestionLines({ stop }: { stop: Stop }) {
  const question = stop.questions?.[0]?.question;
  return (
    <>
      <span className="r1-stop-lines">
        <span className="r1-label r1-quiet">{STOP_KIND.question}</span>
        {question && <p className="r1-question">{question}</p>}
      </span>
      {stop.pick?.reason && <p className="r1-stop-reason">{`PM: ${stop.pick.reason}`}</p>}
    </>
  );
}

function StoppedTile({
  track,
  stop,
  now,
}: {
  track: Track;
  stop: Stop;
  now: number;
}) {
  const asking = stop.kind === "question";
  const what = stopWhat(stop);
  const advice = adviceOf(stop);
  return (
    <section
      className="r1-tile r1-tile-stopped"
      data-theme={themeOf(track.theme)}
      role="group"
      aria-label={`Shown: ${track.dev}`}
    >
      <span className="r1-tile-head">
        <span className="r1-name">
          <span
            className={`r1-colour-dot r1-colour-dot-${cardColourOf(track)}`}
          />
          {track.dev}
        </span>
        <span className="r1-chip-stopped">
          {asking ? `Stopped · ${chipClockText(stop.since, now)}` : "Stopped"}
        </span>
      </span>
      {asking ? (
        <QuestionLines stop={stop} />
      ) : (
        <>
          <span className="r1-big-number">{clockText(stop.since, now)}</span>
          <span className="r1-stop-lines">
            <span className="r1-label r1-quiet">{`${STOP_KIND[stop.kind]} · ${stop.tool}`}</span>
            {what && <code className="r1-command">{what}</code>}
            {advice && <span className="r1-quiet">{advice}</span>}
          </span>
        </>
      )}
    </section>
  );
}

// A question's options (#200039698, R1Ask), in the other Devs' tiles' place: 64-px bars, the PM session's pick filled
// with the Dev's colour and marked PM'S PICK, the others on Cloud 800. Only shown — the R1 does not answer by tapping.
export function QuestionOptions({ track, stop }: { track: Track; stop: Stop }) {
  const options = stop.questions?.[0]?.options ?? [];
  if (options.length === 0) return null;
  return (
    <ul className="r1-options" aria-label="Options">
      {options.map((option, i) => {
        const picked = stop.pick?.option === i;
        return (
          <li key={i} className={picked ? `r1-option r1-option-${cardColourOf(track)}` : "r1-option"}>
            <span className="r1-option-label">{option.label}</span>
            {picked && <span className="r1-option-pick">PM's pick</span>}
          </li>
        );
      })}
    </ul>
  );
}

// A tap anywhere on a small tile — also on the part of one cut at the right edge — makes its Dev the big tile, as a
// turn of the wheel would (#200039671); the header and the bar follow, so a tap never runs another Dev's action.
// A stop, then a next action, is told in its stage: the big tile never moves to it by itself (#200039693).
export function SmallTile({
  track,
  stop,
  next,
  now,
  onTap,
}: {
  track: Track;
  stop?: Stop;
  next?: NextAction;
  now: number;
  onTap: () => void;
}) {
  const since = stop?.since ?? next?.createdAt ?? track.since;
  const stage = stop ? "Stopped" : next ? "Next action" : track.stage;
  return (
    <li
      className={`r1-small r1-small-${cardColourOf(track)}${stop ? " r1-small-stopped" : ""}`}
      data-theme={themeOf(track.theme)}
    >
      <button type="button" className="r1-small-tap" onClick={onTap}>
        <span className="r1-name">
          <span
            className={`r1-colour-dot r1-colour-dot-${cardColourOf(track)}`}
          />
          {track.dev}
        </span>
        <span
          className={
            isStartTrouble(stage)
              ? "r1-small-stage r1-small-stage-alert"
              : "r1-small-stage"
          }
        >
          {since === undefined
            ? stage
            : `${stage} · ${shortWaited(since, now)}`}
        </span>
      </button>
    </li>
  );
}

// The big tile: the Dev stopped, or at work.
export function BigTile({
  track,
  stop,
  next,
  now,
  choosing,
  previewOpened,
}: {
  track: Track;
  stop?: Stop;
  next?: NextAction;
  now: number;
  choosing?: boolean;
  previewOpened?: boolean;
}) {
  return stop ? (
    <StoppedTile track={track} stop={stop} now={now} />
  ) : (
    <WorkingTile track={track} next={next} now={now} choosing={choosing} previewOpened={previewOpened} />
  );
}
