import type { Connection, MonitorState, NextAction, PermissionDecision, Stop, Track } from "../../monitor/types";
import type { ActionResponse } from "../../monitor/wire";
import { inTurn } from "../in-turn";
import { devOf } from "../dev-key";
import { isDeaf } from "../not-listening";
import { MacKeys, type BringForward } from "../MacKeys";
import { MacStatus } from "../MacStatus";
import { acceptWords, isDecline, isMerge, mergeWords, rejectedWho, rejectWords } from "../run-command";
import { judgedKey, type AcceptStory, type RejectStory } from "../use-accept";
import { cardColourOf } from "../TrackCard";
import { themeOf } from "../../monitor/dev-colors";
import { SECOND_TICK_MS, useClock } from "../use-clock";
import { AskTile } from "./AskTile";
import { BigTile, SmallTile } from "./R1Tiles";
import { QuestionOptions } from "./QuestionOptions";
import { R1DrainStage } from "./R1DrainCard";
import { AcceptBar, ChooseBar, NextBar, NothingBar, StopBar } from "./R1Bar";
import { usePreviewOpened } from "./use-preview-opened";
import { DemoMark } from "../DemoMark";
import { OutOfDateMark } from "../OutOfDateMark";
import { reportWaitOf, type OpenHere } from "../accept-waits";
import type { AskKind } from "./r1-words";
import { useAsk } from "./use-ask";
import { useDrainCard } from "./use-drain-card";
import { useR1Accept } from "./use-r1-accept";
import { useR1Run, type RunAction } from "./use-r1-run";
import { useShownDev } from "./use-shown-dev";
import { useTileSlide } from "./use-tile-slide";
import { answersMessageStop } from "../message-stop-next";
import "./R1Screen.css";

// The R1's layout (#200039622): the phone's 50:50 halves cut the cards in half on its 404×539 screen. Instead one
// header line, one big tile for the Dev shown, the other Devs as small tiles, and one bar at the bottom. The wheel
// moves the big tile from Dev to Dev (#200039623); the bar is tapped, twice for a decline (#200039624); a merge
// drains the Dev's colour out of a big card as the wheel turns down (#200039655).

const isOf = (track: { product: string; dev: string }) => (item: { product: string; dev: string }) => devOf(item) === devOf(track);

// versionsDiffer: the panel reloaded for the runner's commit and still is not on it (#200039661).
type HeaderProps = {
  shown: Track;
  tracks: Track[];
  stops: Stop[];
  connection?: Connection;
  lastSignalAt?: number;
  now: () => number;
  cancelsIn?: number;
  versionsDiffer?: boolean;
  updateHeld?: boolean;
  // The shown product's monitor files are older than the runner needs (#200039761).
  outOfDate?: boolean;
  demo?: boolean;
};

// The Mac after the product's name is the Flip's laptop (#200039671): quiet, or crossed out in Peach with how long
// it has been lost, with the Flip's "≠" for a panel on another version. Before pairing the words still say so.
// While the R1 asks, the count to its cancel takes the dots' place.
// demo: the page shows demo data, and says so after the Mac (#200039691).
function Header({ shown, tracks, stops, connection, lastSignalAt, now, cancelsIn, versionsDiffer, updateHeld, outOfDate, demo }: HeaderProps) {
  return (
    <header className="r1-header">
      <span className="r1-header-left">
        <span className="r1-product">{shown.product}</span>
        {connection === "not-paired" ? (
          <span className="r1-mac r1-mac-not-paired">Not paired</span>
        ) : (
          <MacStatus connection={connection} lastSignalAt={lastSignalAt} now={now} versionsDiffer={versionsDiffer} updateHeld={updateHeld} />
        )}
        {outOfDate && <OutOfDateMark />}
        {demo && <DemoMark />}
      </span>
      {cancelsIn !== undefined ? (
        <span className="r1-label r1-cancels">Cancels in {cancelsIn}</span>
      ) : (
        <span className="r1-dots">
          {tracks.map((track) => {
            const current = devOf(track) === devOf(shown);
            const stopped = stops.some(isOf(track));
            const classes = ["r1-dot", current && "r1-dot-current", stopped && "r1-dot-stopped"].filter(Boolean).join(" ");
            const label = [`${track.product} ${track.dev}`, current && "shown", stopped && "stopped"].filter(Boolean).join(", ");
            return <span key={devOf(track)} className={classes} role="img" aria-label={label} />;
          })}
        </span>
      )}
    </header>
  );
}

// A decline asks once more (#200039624); ready and the fixed sentences run on one tap, as on the phone.
const askKindOf = (action: NextAction): AskKind | null => (isDecline(action) ? "decline" : null);

// onRun / onAnswer / onAccept: the same runner calls as the phone's buttons; absent when nothing can run (a source
// without a Mac).
type Props = {
  state: MonitorState;
  now: () => number;
  lost: boolean;
  onRun?: RunAction;
  onAnswer?: (id: string, decision: PermissionDecision) => Promise<ActionResponse>;
  // A question's option, as the Flip's (#200040058).
  onPick?: (id: string, option: number) => Promise<ActionResponse>;
  onAccept?: AcceptStory;
  // The Mac's Reject (#200039728); absent, REJECT stays off.
  onReject?: RejectStory;
  // The demo opens its acceptance in place (#200039691).
  onOpenHere?: OpenHere;
  // Brings a Mac key's app forward (#200039686).
  onBring?: BringForward;
};

export function R1Screen({ state, now, lost, onRun, onAnswer, onPick, onAccept, onReject, onOpenHere, onBring }: Props) {
  const time = useClock(now, SECOND_TICK_MS);
  const stops = inTurn(state.stops ?? []);
  const nextActions = state.nextActions ?? [];
  const ask = useAsk(nextActions);
  const { runOf, start } = useR1Run(onRun);
  const merge = useDrainCard(nextActions, (action) => action.id, start);
  // A story on acceptance (#200039656): accepted with the same drain card as a merge, once it is ready.
  const accepts = useR1Accept(state.tracks, stops, onAccept, onReject);
  const acceptCard = accepts.card;
  // A Reject (#200039728) has its own card, draining Cloud 400.
  const rejectCard = accepts.rejectCard;
  // While it asks or a drain card is open, a new stop waits and the wheel is theirs, not the tiles' (#200039623,
  // #200039624, #200039655), while MERGED or ACCEPTED plays and the wheel settles after it (#200039657). Their action
  // keeps the screen — even if that very Dev stops meanwhile.
  const holdingNext = ask.asking ?? merge.card ?? merge.merged ?? undefined;
  const holdingAccept = acceptCard.card ?? acceptCard.merged ?? rejectCard.card ?? rejectCard.merged ?? undefined;
  const holding = holdingNext ?? holdingAccept;
  const settling = merge.settling ?? acceptCard.settling ?? rejectCard.settling ?? undefined;
  const { shown, choose, turn } = useShownDev(state.tracks, stops, [...nextActions, ...accepts.waits], holding ? devOf(holding) : settling);
  const { leaving, incoming, outgoing, row } = useTileSlide(turn, shown && devOf(shown));
  const stop = holding ? undefined : shown && stops.find(isOf(shown));
  const next = holdingNext ?? (holdingAccept ? undefined : shown && nextActions.find(isOf(shown)));
  const shownAccept = stop || next || !shown ? undefined : accepts.waits.find(isOf(shown));
  const preview = usePreviewOpened(next);
  // The Mac keys are the last row on every R1 screen (#200039686).
  const keys = <MacKeys keys={state.macKeys} onBring={onBring} tapBuzz="tick" />;
  // A lost Mac (#200039698, R1NotConnected): the panel dims under the notice's veil.
  const rootClass = lost ? "r1 r1-lost" : "r1";
  if (!shown)
    return (
      <main className={rootClass} inert={lost}>
        {keys}
      </main>
    );
  // The Devs the wheel shows next, in order (#200039981): the runner's order from just after the shown Dev, wrapping.
  const at = state.tracks.findIndex(isOf(shown));
  const others = [...state.tracks.slice(at + 1), ...state.tracks.slice(0, at)];
  // The Dev sliding out with the wheel, drawn over the stage until its slide is over (#200039672).
  const leavingTrack = leaving === undefined ? undefined : state.tracks.find((track) => devOf(track) === leaving);
  const colour = cardColourOf(shown);
  const asking = ask.asking ? askKindOf(ask.asking) : null;

  function tap(action: NextAction) {
    if (isMerge(action)) return merge.open(action);
    const kind = askKindOf(action);
    if (kind && !ask.asking) return ask.start(action);
    ask.cancel();
    void start(action);
  }

  const queued = next !== undefined && (state.held ?? []).some((held) => held.action === next.id);
  // The report of a report-only Chore (#200039700): its stop's bar offers ACCEPT, as a story on acceptance does.
  const reportWait = stop && reportWaitOf(stop);
  // Accept or reject? (#200039728): a story ready to accept — not a Chore's report — is chosen first, with a tap.
  // Once rejected here it says so on the bar until the Dev moves on, whatever Tracker Boot says meanwhile.
  const rejectedHere = shownAccept !== undefined && accepts.rejectRun.step === "rejected" && accepts.rejectRun.story === judgedKey(shownAccept);
  const choosing = shownAccept !== undefined && ((shownAccept.state === "ready" && !shownAccept.report && onAccept !== undefined) || rejectedHere);
  const bar = reportWait ? (
    <AcceptBar wait={reportWait} run={accepts.run} canPress={onAccept !== undefined} onTap={() => acceptCard.open(reportWait)} />
  ) : stop && !answersMessageStop(stop, next) ? (
    <StopBar key={`${devOf(stop)}/${stop.since}`} stop={stop} colour={colour} onAnswer={onAnswer} onPick={onPick} />
  ) : next ? (
    <NextBar action={next} asking={asking} queued={queued} previewOpened={preview.opened} onOpenPreview={preview.open} canPress={onRun !== undefined} run={runOf(next)} onTap={() => tap(next)} />
  ) : choosing ? (
    <ChooseBar wait={shownAccept} acceptRun={accepts.run} rejectRun={accepts.rejectRun} canReject={onReject !== undefined} onAccept={() => acceptCard.open(shownAccept)} onReject={() => rejectCard.open(shownAccept)} />
  ) : shownAccept ? (
    <AcceptBar wait={shownAccept} run={accepts.run} canPress={onAccept !== undefined} onTap={() => acceptCard.open(shownAccept)} onOpenHere={onOpenHere} />
  ) : (
    <NothingBar deaf={isDeaf(shown.product, state.notListening ?? [])} />
  );

  const header = <Header
      shown={shown}
      tracks={state.tracks}
      stops={stops}
      connection={state.connection}
      lastSignalAt={state.lastSignalAt}
      now={now}
      cancelsIn={asking ? ask.left : undefined} versionsDiffer={state.versionsDiffer} updateHeld={state.updateHeld} outOfDate={state.filesOutOfDate?.includes(shown.product)} demo={state.demo} />;
  const colourOf = (item: { product: string; dev: string }) => cardColourOf(state.tracks.find(isOf(item)) ?? shown);
  // The screen is in the shown Dev's project theme (#200039762) — a drain card's, while one is open.
  const themeHere = (item?: { product: string; dev: string }) => themeOf((item && state.tracks.find(isOf(item)))?.theme ?? shown.theme);

  // A drain card takes the screen under the header: a merge's (#200039655), or an Accept's (#200039656).
  const mergeCard = merge.merged ?? merge.card;
  const acceptOpen = acceptCard.merged ?? acceptCard.card;
  const rejectOpen = rejectCard.merged ?? rejectCard.card;
  if (mergeCard || acceptOpen || rejectOpen) {
    const sinceOf = (item: { product: string; dev: string }) => state.tracks.find(isOf(item))?.since ?? now();
    const stage = rejectOpen ? (
      <R1DrainStage words={rejectWords(rejectOpen, time, "r1")} dev={rejectOpen.dev} since={sinceOf(rejectOpen)} colour="reject" drain={rejectCard} now={time} backText="Tap to go back" doneWho={rejectedWho(rejectOpen.dev)} mark="redo" />
    ) : mergeCard ? (
      <R1DrainStage words={mergeWords(mergeCard)} dev={mergeCard.dev} since={mergeCard.createdAt} colour={colourOf(mergeCard)} drain={merge} now={time} backLine />
    ) : (
      <R1DrainStage words={acceptWords(acceptOpen!)} dev={acceptOpen!.dev} since={state.tracks.find(isOf(acceptOpen!))?.since ?? now()} colour={colourOf(acceptOpen!)} drain={acceptCard} now={time} />
    );
    return (
      <main className={rootClass} inert={lost} data-theme={themeHere(rejectOpen ?? mergeCard ?? acceptOpen ?? undefined)}>
        {header}
        {stage}
        {keys}
      </main>
    );
  }

  return (
    <main className={rootClass} inert={lost} data-theme={themeHere()}>
      {header}
      {asking && next ? (
        <AskTile action={next} kind={asking} colour={colour} />
      ) : (
        <>
          <div className="r1-stage">
            <div ref={incoming} className="r1-stage-slot">
              <BigTile track={shown} stop={stop} next={next} now={time} choosing={choosing} previewOpened={preview.opened} />
            </div>
            {leavingTrack && (
              <div ref={outgoing} className="r1-stage-slot r1-tile-leaving" aria-hidden="true" inert>
                <BigTile track={leavingTrack} stop={stops.find(isOf(leavingTrack))} next={nextActions.find(isOf(leavingTrack))} now={time} />
              </div>
            )}
          </div>
          {/* A question's options (R1Ask) take the room of the other Devs' tiles; the dots still say who else there
              is. The choice is only the bar's two tiles, so the other Devs stay while choosing (#200039980). */}
          {stop?.kind === "question" && <QuestionOptions key={`${devOf(stop)}/${stop.since}`} track={shown} stop={stop} onPick={onPick} />}
          {others.length > 0 && stop?.kind !== "question" && (
            <ul ref={row} className="r1-others" aria-label="Other Devs">
              {others.map((track) => (
                <SmallTile key={devOf(track)} track={track} stop={stops.find(isOf(track))} next={nextActions.find(isOf(track))} now={time} onTap={() => choose(devOf(track))} />
              ))}
            </ul>
          )}
        </>
      )}
      {bar}
      {keys}
    </main>
  );
}
