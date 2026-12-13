import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useCycle } from "./use-cycle";
import { useBigDev } from "./use-big-dev";
import type { AnsweredAtMac, MonitorSource, MonitorState, NextAction, NotListening, Stop } from "../monitor/types";
import { DisconnectedNotice } from "./DisconnectedNotice";
import { devOf } from "./dev-key";
import { inTurn } from "./in-turn";
import { MacKeys } from "./MacKeys";
import { MacStatus } from "./MacStatus";
import { NextActionPanel } from "./NextActionPanel";
import { ProductPages } from "./ProductPages";
import { waitsIn, type Waits } from "./product-waits";
import { useShownProduct } from "./use-shown-product";
import { OutOfDateMark } from "./OutOfDateMark";
import { useHandOver } from "./use-hand-over";
import { useArrival } from "./use-arrival";
import { CHANGE_VARS } from "../design/motion";
import { StopPanel } from "./StopPanel";
import { answersMessageStop } from "./message-stop-next";
import { answeredAtMacText, heldText, lastRunStands, STARTING_TEXT } from "./run-command";
import { StartingCard } from "./RunningLine";
import { useStarting } from "./use-starting";
import { acceptWaitsOf, reportWaitOf } from "./accept-waits";
import { notListeningAdvice, NOT_LISTENING_TITLE, startedNotHeardText } from "./not-listening";
import { AcceptPanel } from "./AwaitAccept";
import { DemoMark } from "./DemoMark";
import { cardColourOf, TrackCard } from "./TrackCard";
import { themeOf } from "../monitor/dev-colors";
import { SECOND_TICK_MS, useClock } from "./use-clock";
import { useAcceptedHere } from "./accepted-here";
import { R1Screen } from "./r1/R1Screen";
import { hasRoad, RoadAhead } from "./RoadAhead";
import { useScreenLayout } from "./screen-layout";
import "./MonitorScreen.css";

// Before pairing there are no pages to put a header on: one line says what to do. Once paired, the Mac's status is
// in each page's header line (#200039573).
const NOT_PAIRED_TEXT = "Not paired — plug the phone into the Mac and open the runner's setup page on the Mac.";

const keyOf = (action: NextAction) => `${action.product}/${action.id}`;

// One stop is one Dev stopping at one moment.
const stopKey = (stop: Stop) => `${devOf(stop)}/${stop.since}`;

// A prompt closed with No or Esc in the terminal (#200039302) leaves the same line the phone's own answers do —
// once: the runner says it on every poll until the Dev's next event, and a later answer is not covered by it.
function useNoteForNewAnswers(answered: AnsweredAtMac[], note: (text: string) => void) {
  const noted = useRef(new Set<string>());
  useEffect(() => {
    const fresh = answered.filter((a) => !noted.current.has(a.id));
    noted.current = new Set(answered.map((a) => a.id));
    const latest = fresh.sort((a, b) => a.at - b.at).at(-1);
    if (latest) note(answeredAtMacText(latest));
  }, [answered, note]);
}

const NO_ANSWERED: AnsweredAtMac[] = [];

// Fixed 50:50 split. On the Flip5 folded at 90° the fold line is the boundary;
// a plain phone stacks the same two halves in portrait.
// While the Mac is lost, the top half and the Mac keys are inert; the bottom half says so in place of the action
// (#200039285, #200039697).
type Props = { source: MonitorSource; now?: () => number };

const NO_STOPS: Stop[] = [];
const NO_ACTIONS: NextAction[] = [];
const NO_WARNINGS: NotListening[] = [];

export function MonitorScreen({ source, now = Date.now }: Props) {
  const [said, setState] = useState<MonitorState>({ tracks: [] });
  // An Accept made here shows at once on every track (#200039656).
  const accepts = useAcceptedHere(source.acceptStory?.bind(source), now);
  const state: MonitorState = { ...said, tracks: accepts.withAccepted(said.tracks) };
  // What the phone last answered on a permission prompt (#200039300) or a question (#200039396): kept after the card clears.
  const [answerNote, setAnswerNote] = useState<string | null>(null);
  useEffect(() => source.subscribe(setState), [source]);
  useNoteForNewAnswers(state.answeredAtMac ?? NO_ANSWERED, setAnswerNote);
  // The big card counts seconds (#200039682).
  const time = useClock(now, SECOND_TICK_MS);
  const layout = useScreenLayout(window);
  const lost = state.connection === "reconnecting";
  const allStops = state.stops ?? NO_STOPS;
  const notListening = state.notListening ?? NO_WARNINGS;
  // The bottom half is about the product shown on top only (#200039570); another product's wait is on its dot (#200039751).
  const { products, shown, show } = useShownProduct(state.tracks);
  // It follows by a hand-over (#200039571): the old product until its parts have left, nothing pressable until the new
  // parts are in place.
  const body = useRef<HTMLDivElement>(null);
  const { showing, changing } = useHandOver(shown, body);
  const { starting, start } = useStarting(state.tracks);
  const everywhere: Waits = { stops: allStops, notListening, nextActions: state.nextActions ?? NO_ACTIONS };
  const { nextActions, stops, notListening: deafHere } = products.length > 1 ? waitsIn(showing, everywhere) : everywhere;
  const ordered = inTurn(stops);
  // Merged stories waiting for my Accept (#200039654), in the product shown on top only, like its other waits.
  const acceptWaits = acceptWaitsOf(products.length > 1 ? state.tracks.filter((t) => t.product === showing) : state.tracks);
  // One Dev on the page has the big card, and the bottom half is about that Dev alone (#200039682): its stop, else its
  // next action, else its ready run starting, else its story on acceptance, else "Nothing to do" for it. Only a tap —
  // on a card, or "+N more" on a stop — makes another Dev big.
  const { bigOf, choose } = useBigDev(state.tracks, products, allStops, [...everywhere.nextActions, ...acceptWaitsOf(state.tracks)]);
  const big = bigOf(showing);
  const bigKey = big && devOf(big);
  const isBig = (who: { product: string; dev: string }) => devOf(who) === bigKey;
  const stopAt = ordered.findIndex(isBig);
  const stop = ordered[stopAt];
  // The report of a report-only Chore (#200039700) is accepted on its own card, drained like a merged story.
  const reportWait = stop && reportWaitOf(stop);
  // "+N more" on a stop goes on to the next stopped Dev in turn, and makes it big.
  const showNextStop = () => choose(ordered[(stopAt + 1) % ordered.length]);
  // A Dev's pending actions come oldest first; one is shown at a time (#200039294).
  const { shown: cycledNext } = useCycle(nextActions.filter(isBig), keyOf);
  const next = stop ? undefined : cycledNext;
  // A new one arrives into place (#200039572), the hand-over's way; nothing in the bottom half is pressable until it is.
  const arriving = useArrival(next && keyOf(next), showing, body);
  // A Dev stopped with a message takes the PM session's next action under what it said (#200039730).
  const underStop = answersMessageStop(stop, cycledNext) ? cycledNext : undefined;
  const pressable = next ?? underStop;
  // A ready run from here is said until its Dev has started (#200039685): in the main place for the big Dev, otherwise
  // as a quiet line.
  const startingHere = (products.length > 1 ? starting.filter((who) => who.product === showing) : starting).filter((who) => !pressable || devOf(who) !== devOf(pressable));
  const mainStarting = stop || next ? undefined : startingHere.find(isBig);
  const mainAccept = stop || next || mainStarting ? undefined : acceptWaits.find(isBig);
  // The bottom half takes the big Dev's colour (#200039543).
  const colour = cardColourOf(big);
  const notHeard = lastRunStands(state.lastRun, nextActions) ? startedNotHeardText(state.lastRun, notListening) : null;
  // A sentence the Mac holds for the shown action is said on its panel (#200039724), not again as a quiet line.
  const nextQueued = pressable !== undefined && (state.held ?? []).some((held) => held.action === pressable.id);

  const macKeys = <MacKeys keys={state.macKeys} onBring={source.bringForward?.bind(source)} />;

  // The demo opens its acceptance in place (#200039691); the runner's link is followed.
  const openHere = source.openAcceptance && ((wait: { product: string; dev: string }) => source.openAcceptance!(wait.product, wait.dev));

  // The R1's small 3:4 screen takes its own layout (#200039622); the notes above hold for both.
  if (layout === "r1")
    return (
      <>
        <R1Screen state={state} now={now} lost={lost} onRun={source.runAction?.bind(source)} onAnswer={source.answerPermission?.bind(source)} onPick={source.answerQuestion?.bind(source)} onAccept={accepts.acceptStory} onReject={source.rejectStory?.bind(source)} onOpenHere={openHere} onBring={source.bringForward?.bind(source)} />
        {lost && <DisconnectedNotice lastSignalAt={state.lastSignalAt} now={now} />}
      </>
    );

  return (
    // While the Mac is lost the header's chip says so and everything under it dims (#200039573).
    // The times its stylesheets' small changes take come from motion.ts (#200039572).
    <main className={`monitor${lost ? " monitor-lost" : ""}`} style={CHANGE_VARS as CSSProperties}>
      <section className="monitor-half monitor-tracks" aria-label="Tracks" inert={lost}>
        {state.connection === "not-paired" && (
          <p className="connection" role="status">
            {NOT_PAIRED_TEXT}
          </p>
        )}
        <ProductPages
          tracks={state.tracks}
          products={products}
          shown={shown}
          onShow={show}
          waits={everywhere}
          header={(product) => (
            <>
              {notListening.some((w) => w.product === product) && <span className="pm-not-listening">PM NOT LISTENING</span>}
              {state.filesOutOfDate?.includes(product) && <OutOfDateMark />}
              {state.demo && <DemoMark />}
              <MacStatus connection={state.connection} lastSignalAt={state.lastSignalAt} now={now} versionsDiffer={state.versionsDiffer} updateHeld={state.updateHeld} />
            </>
          )}
          card={(track) => (
            <TrackCard
              key={devOf(track)}
              track={track}
              big={bigOf(track.product) === track}
              stop={allStops.find((s) => devOf(s) === devOf(track))}
              next={everywhere.nextActions.find((a) => devOf(a) === devOf(track))}
              onTap={() => choose(track)}
              now={time}
            />
          )}
        />
      </section>
      {/* The bottom half in the big Dev's project theme (#200039762), as its colour is its slot there. */}
      <section className="monitor-half monitor-actions" aria-label="Actions" data-theme={themeOf(big?.theme)}>
        {lost ? (
          // The Flip says a lost Mac in the bottom half (#200039697), in place of the action: nothing to press under it
          // but the Mac keys, which are off.
          <DisconnectedNotice lastSignalAt={state.lastSignalAt} now={now} flip />
        ) : (
          <div className="actions-body" ref={body} inert={changing || arriving}>
            {reportWait ? (
              <AcceptPanel key={stopKey(stop!)} wait={reportWait} colour={colour} onAccept={accepts.acceptStory} now={time} />
            ) : stop ? (
              // Keyed by the stop: a new prompt starts unpressed.
              <StopPanel key={stopKey(stop)} stop={stop} colour={colour} others={ordered.length - 1} onShowNext={showNextStop} onAnswer={source.answerPermission?.bind(source)} onPick={source.answerQuestion?.bind(source)} onAnswered={setAnswerNote}
                now={now}
                answer={underStop && <NextActionPanel key={keyOf(underStop)} action={underStop} colour={colour} queued={nextQueued} now={now} onRun={source.runAction?.bind(source)} onStarted={start} inStop />}
              />
            ) : next ? (
              // Keyed by the action: a new one starts unpressed, without the last one's confirmation or refusal.
              <NextActionPanel key={keyOf(next)} action={next} colour={colour} queued={nextQueued} now={now} onRun={source.runAction?.bind(source)} onStarted={start} />
            ) : mainStarting ? (
              <StartingCard who={mainStarting} colour={colour} />
            ) : mainAccept ? (
              <AcceptPanel key={`${devOf(mainAccept)}/${mainAccept.story}`} wait={mainAccept} colour={colour} onAccept={accepts.acceptStory} onReject={source.rejectStory?.bind(source)} onOpenHere={openHere} now={time} />
            ) : deafHere.length > 0 ? (
              // Work may wait unseen: the PM session has not read a Dev's event (#200039658).
              <div className="actions-not-listening" role="status">
                <p className="actions-not-listening-title">{NOT_LISTENING_TITLE}</p>
                <p className="actions-not-listening-advice">{notListeningAdvice(deafHere[0].product)}</p>
              </div>
            ) : hasRoad(big) ? (
              // Nothing waits on the big Dev, and its story has a place on the road (#200039695): what comes, and where I act.
              <RoadAhead track={big} colour={colour} />
            ) : (
              // Nothing waits on the big Dev (#200039682): its label says whose "nothing" it is.
              <div className="actions-empty">
                {big && <span className="actions-empty-who">{`${big.product} · ${big.dev}`}</span>}
                <p className="actions-empty-text">Nothing to do</p>
              </div>
            )}
            {/* The quiet lines under the main place: they give up their height first and scroll here. Only the shown Dev's
                action is above them — another Dev's story waiting for my Accept is told by its card (#200039681). */}
            <div className="actions-quiet">
              {(state.held ?? []).filter((held) => held.action !== pressable?.id).map((held) => (
                <p key={`${held.product}/${held.dev}`} className="actions-last-run actions-held" role="status">
                  {heldText(held)}
                </p>
              ))}
              {startingHere
                .filter((who) => who !== mainStarting)
                .map((who) => (
                  <p key={devOf(who)} className="actions-last-run" role="status">
                    {who.dev} · {STARTING_TEXT}
                  </p>
                ))}
              {notHeard && <p className="actions-last-run actions-not-heard">{notHeard}</p>}
              {answerNote && (
                <p className="actions-last-run" role="status">
                  {answerNote}
                </p>
              )}
            </div>
          </div>
        )}
        {/* The Mac keys at the foot of the bottom half (#200039686). */}
        {lost ? (
          <div className="actions-keys-off" inert>
            {macKeys}
          </div>
        ) : (
          macKeys
        )}
      </section>
    </main>
  );
}
