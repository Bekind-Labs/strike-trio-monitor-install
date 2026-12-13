import { useLayoutEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../../animate/preferences";
import { slidPercent, slideRow, slideTiles, slidX } from "../../animate/slide";
import type { WheelTurn } from "./use-shown-dev";

// The big tile slides with the wheel (#200039672). leaving: the Dev whose tile is sliding out, drawn as a copy beside
// the new one until the slide is over. A notch before then does not queue another slide: the one playing is cut short
// and the tile now going out starts from where it was caught. With reduced motion nothing slides.
// The row of small tiles moves one place in the same slide (#200039982), cut short and carried on the same way.
// shown: the Dev in the big tile. The row scrolls sideways, and a tap on its part-hidden tile or a swipe scrolls it on;
// once the big tile moves the row starts again at its first tile, the Dev right after (#200040107).
export function useTileSlide(turn: WheelTurn | undefined, shown: string | undefined) {
  const [leaving, setLeaving] = useState<WheelTurn>();
  const [lastTurn, setLastTurn] = useState(turn);
  if (turn !== lastTurn) {
    setLastTurn(turn);
    if (turn && !prefersReducedMotion()) setLeaving(turn);
  }

  const incoming = useRef<HTMLDivElement>(null);
  const outgoing = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLUListElement>(null);
  const caught = useRef(0);
  const rowCaught = useRef(0);
  useLayoutEffect(() => {
    if (!leaving) return;
    const [out, into] = [outgoing.current, incoming.current];
    if (!out || !into) return setLeaving(undefined);
    const timeline = slideTiles(out, into, leaving.dir, caught.current, () => setLeaving(undefined));
    const tiles = [...(row.current?.children ?? [])];
    if (tiles.length > 0) timeline.add(slideRow(tiles, leaving.dir, stepOf(tiles), rowCaught.current), 0);
    return () => {
      caught.current = slidPercent(into);
      // A tile still in the row says where the row was caught; the one that moved into the big tile is gone.
      rowCaught.current = slidX(tiles.find((tile) => tile.isConnected));
      timeline.kill();
    };
  }, [leaving]);

  // A slide that ran to its end leaves nothing to carry on from.
  useLayoutEffect(() => {
    if (leaving) return;
    caught.current = 0;
    rowCaught.current = 0;
  }, [leaving]);

  useLayoutEffect(() => {
    if (row.current) row.current.scrollLeft = 0;
  }, [shown]);

  return { leaving: leaving?.from, incoming, outgoing, row };
}

// One place in the row: from one tile to the next, or a lone tile's width and the gap after it. Layout positions, so
// a tile caught mid-slide or a scrolled row does not change it.
function stepOf(tiles: Element[]): number {
  const [first, second] = tiles as HTMLElement[];
  if (second) return second.offsetLeft - first.offsetLeft;
  const gap = parseFloat(getComputedStyle(first.parentElement ?? first).columnGap) || 0;
  return first.offsetWidth + gap;
}
