// Whether someone waits on the PM now (#200039760): a Dev stopped. The runner does not restart for an update then
// (updater.ts) — a restart must never drop a stop. Merge and Accept waits do not hold it: they are worked out again
// after a restart, and a merged Mac-side story is checked on the updated runner itself (Heewon, 2026-12-07).
import type { MonitorState } from "../src/monitor/types.ts";

export function isWaitingOnMe({ stops = [] }: Pick<MonitorState, "stops" | "tracks">): boolean {
  return stops.length > 0;
}
