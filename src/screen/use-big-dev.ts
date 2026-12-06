import { useState } from "react";
import type { Stop, Track } from "../monitor/types";
import { devOf } from "./dev-key";
import { shownTrackOf } from "./shown-track";

type Who = { product: string; dev: string };

// The Dev with the big card on the Flip (#200039682), one per product page, by its product/dev key — every page, so a
// page swiped to already has its own. When a page is first seen, or its big Dev has gone, the R1's rule picks it once
// (#200039622): a stopped Dev first, then one with a next action or a story on acceptance, then the first Dev. After
// that only a tap changes it: the top half never moves by itself (#200039449). waiting: next actions and stories on
// acceptance, oldest first.
export function useBigDev(tracks: Track[], products: string[], stops: Stop[], waiting: Who[]) {
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const big: Record<string, Track | undefined> = {};
  const picked: Record<string, string> = {};
  for (const product of products) {
    const here = tracks.filter((track) => track.product === product);
    const kept = here.find((track) => devOf(track) === chosen[product]);
    const opening = kept ? undefined : shownTrackOf(here, stops.filter((s) => s.product === product), waiting.filter((w) => w.product === product));
    big[product] = kept ?? opening;
    if (opening) picked[product] = devOf(opening);
  }
  // Held at once (React's "adjusting state when a prop changes"), so a wait that arrives later does not move it.
  if (Object.keys(picked).length > 0) setChosen({ ...chosen, ...picked });
  return {
    bigOf: (product: string) => big[product],
    choose: (who: Who) => setChosen((was) => ({ ...was, [who.product]: devOf(who) })),
  };
}
