import { useEffect, useState } from "react";

// How often a "N min ago" line re-reads the clock.
export const MINUTE_TICK_MS = 10_000;

// How often the R1's big number re-reads the clock: it counts seconds (#200039622).
export const SECOND_TICK_MS = 1_000;

// The time now, re-read every tickMs so "ago" lines move without the source saying anything new.
export function useClock(now: () => number, tickMs = MINUTE_TICK_MS): number {
  const [time, setTime] = useState(now);
  useEffect(() => {
    const tick = setInterval(() => setTime(now()), tickMs);
    return () => clearInterval(tick);
  }, [now, tickMs]);
  return time;
}
