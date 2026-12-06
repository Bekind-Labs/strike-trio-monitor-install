import type { Stop, Track } from "../monitor/types";
import { inTurn } from "./in-turn";
import { devOf } from "./dev-key";

// The Dev shown big — the R1's big tile (#200039622) and the Flip's big card when a page opens (#200039682): the one
// with a stop first (in the bottom half's order), then the one with a next
// action (oldest first) — or a story on acceptance (#200039656), after them — then the first Dev, until the wheel or a
// new stop chooses (use-shown-dev, #200039623).
export function shownTrackOf(tracks: Track[], stops: Stop[], nextActions: { product: string; dev: string }[]): Track | undefined {
  const waiting = [...inTurn(stops), ...nextActions].map(devOf);
  for (const key of waiting) {
    const track = tracks.find((t) => devOf(t) === key);
    if (track) return track;
  }
  return tracks[0];
}
