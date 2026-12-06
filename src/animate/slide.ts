import gsap from "gsap";
import { TILE_SLIDE } from "../design/motion";

// The R1's big tile sliding to the next Dev (#200039672). outgoing starts where it was caught (fromPercent: 0 when the
// tile stood still, part way when a notch cut the last slide short) and leaves the way the wheel turned (dir 1: down,
// so up and out); incoming comes in from the other side. Both are left where they started for the screen to tidy.
export function slideTiles(outgoing: Element, incoming: Element, dir: 1 | -1, fromPercent: number, onDone: () => void): gsap.core.Timeline {
  const { duration, travel, ease } = TILE_SLIDE;
  return gsap
    .timeline({ onComplete: onDone })
    .fromTo(outgoing, { yPercent: fromPercent }, { yPercent: fromPercent - dir * travel, duration, ease }, 0)
    .fromTo(incoming, { yPercent: fromPercent + dir * travel }, { yPercent: 0, duration, ease, clearProps: "transform" }, 0);
}

// Where a tile is in its slide right now, so a cut-short slide goes on from there.
export const slidPercent = (tile: Element | null): number => (tile ? Number(gsap.getProperty(tile, "yPercent")) || 0 : 0);
