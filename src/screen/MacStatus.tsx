import { useId } from "react";
import type { Connection } from "../monitor/types";
import { SECOND_TICK_MS, useClock } from "./use-clock";
import "./MacStatus.css";

// How long the Mac has been lost, as m:ss from its last signal (#200039573); minutes keep counting past an hour.
export function lostForText(lastSignalAt: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - lastSignalAt) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// Lucide "laptop" (ISC licence, lucide.dev), drawn in currentColor at 24px — the Mac, as an icon instead of words
// (Heewon, 2026-12-04: the words wrapped the product's name and ran off the Flip's edge).
const LAPTOP = [
  "M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2z",
  "M20.054 15.987H3.946",
];
const SLASH = "m2 2 20 20";

// The laptop, or — lost — the same laptop crossed out at 45°, with a gap cut where the slash crosses it, as Lucide's
// "-off" icons draw it. The gap is a mask, so its id is this icon's own: every page draws one.
function Laptop({ off }: { off: boolean }) {
  const mask = useId();
  const outline = LAPTOP.map((d) => <path key={d} d={d} />);
  return (
    <svg className="mac-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {off ? (
        <>
          <defs>
            <mask id={mask}>
              <rect width="24" height="24" fill="white" />
              <path d={SLASH} stroke="black" strokeWidth="5" />
            </mask>
          </defs>
          <g mask={`url(#${mask})`}>{outline}</g>
          <path className="mac-slash" d={SLASH} />
        </>
      ) : (
        outline
      )}
    </svg>
  );
}

// Lucide "arrow-down-to-line" (ISC licence, lucide.dev): a new version waiting to come down (#200039848).
const ARROW_DOWN_TO_LINE = ["M12 17V3", "m6 11 6 6 6-6", "M19 21H5"];

function Held() {
  return (
    <svg className="mac-held" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ARROW_DOWN_TO_LINE.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

// Its own clock, so only the icon's time re-renders every second while the Mac is lost.
function MacLost({ lastSignalAt, now }: { lastSignalAt: number | undefined; now: () => number }) {
  const time = useClock(now, SECOND_TICK_MS);
  const lostFor = lastSignalAt === undefined ? undefined : lostForText(lastSignalAt, time);
  return (
    <span className="mac-status mac-lost" role="img" aria-label={lostFor ? `Mac lost for ${lostFor}` : "Mac lost"}>
      <Laptop off />
      {lostFor && <span className="mac-lost-time">{lostFor}</span>}
    </span>
  );
}

// versionsDiffer: the panel reloaded for the runner's commit and still is not on it (#200039661).
// updateHeld: the runner holds a new version until no Dev is stopped (#200039760).
type Props = { connection: Connection | undefined; lastSignalAt: number | undefined; now: () => number; versionsDiffer?: boolean; updateHeld?: boolean };

// One mark at most beside the laptop: the "≠" warns, so it keeps the place over a held update, which sorts itself out.
function connectedName(versionsDiffer: boolean, updateHeld: boolean): string {
  if (versionsDiffer) return "Mac connected, panel on a different version";
  if (updateHeld) return "Mac connected, new version installs when no Dev is stopped";
  return "Mac connected";
}

// The right end of the header line (#200039573): a quiet laptop, or the laptop crossed out in Peach with how long
// the Mac has been lost. Nothing in demo mode, nor before pairing — the not-paired line says what to do then.
// A panel on a different version than the runner gets a Peach "≠" beside the laptop (#200039661) — in the time's
// place, so the worst-case header line still fits the Flip. While the Mac is lost, the lost time keeps the place.
// A new version held until no Dev is stopped gets a quiet arrow in the same place (#200039848) — not Peach: nothing
// is stopped by it.
export function MacStatus({ connection, lastSignalAt, now, versionsDiffer = false, updateHeld = false }: Props) {
  if (connection === "connected")
    return (
      <span className="mac-status" role="img" aria-label={connectedName(versionsDiffer, updateHeld)}>
        <Laptop off={false} />
        {versionsDiffer ? <span className="mac-differs">≠</span> : updateHeld && <Held />}
      </span>
    );
  if (connection === "reconnecting") return <MacLost lastSignalAt={lastSignalAt} now={now} />;
  return null;
}
