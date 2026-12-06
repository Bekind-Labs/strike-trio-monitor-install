import { useClock } from "./use-clock";
import "./DisconnectedNotice.css";

export function lastSignalText(lastSignalAt: number | undefined, now: number): string {
  if (lastSignalAt === undefined) return "No signal from the Mac yet";
  const minutes = Math.floor((now - lastSignalAt) / 60_000);
  return minutes < 1 ? "Last signal just now" : `Last signal ${minutes} min ago`;
}

// Covers the R1's whole screen while it cannot reach the Mac (#200039285): the highest-priority thing on the screen,
// above Dev stops and next actions. What is underneath may be stale.
// flip (#200039697, FlipNotConnected): on the Flip it takes the bottom half's place instead, under the dimmed cards —
// so what may be stale is above it.
// The R1's notice covers the whole screen, so nothing is below it (#200039698, R1NotConnected).
const R1_STALE = "What was on screen may be stale.";

type Props = { lastSignalAt: number | undefined; now: () => number; flip?: boolean };

export function DisconnectedNotice({ lastSignalAt, now, flip = false }: Props) {
  const time = useClock(now);

  return (
    <div className={flip ? "disconnected disconnected-flip" : "disconnected disconnected-r1"} role="alert">
      <p className="disconnected-title">Not connected to Mac</p>
      <p className="disconnected-since disconnected-body">{lastSignalText(lastSignalAt, time)}</p>
      <p className="disconnected-stale disconnected-body">{flip ? "The status above may be stale." : R1_STALE}</p>
    </div>
  );
}
