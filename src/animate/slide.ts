import gsap from "gsap";
import { TILE_SLIDE } from "../design/motion";
import { bezierEase } from "./eases";

const ease = bezierEase(TILE_SLIDE.ease);

// The R1's big tile sliding to the next Dev (#200039672). outgoing starts where it was caught (fromPercent: 0 when the
// tile stood still, part way when a notch cut the last slide short) and leaves the way the wheel turned (dir 1: down,
// so up and out); incoming comes in from the other side. Both are left where they started for the screen to tidy.
export function slideTiles(outgoing: Element, incoming: Element, dir: 1 | -1, fromPercent: number, onDone: () => void): gsap.core.Timeline {
  const { duration, travel } = TILE_SLIDE;
  return gsap
    .timeline({ onComplete: onDone })
    .fromTo(outgoing, { yPercent: fromPercent }, { yPercent: fromPercent - dir * travel, duration, ease }, 0)
    .fromTo(incoming, { yPercent: fromPercent + dir * travel }, { yPercent: 0, duration, ease, clearProps: "transform" }, 0);
}

// The row of small tiles moving one place with the big tile (#200039982): down, the row goes one place left and the
// Dev just left comes in at the right end; up, the other way. The tiles are already in their new order, so each starts
// one place back the way it came (step: one tile and its gap, px), plus fromX when a notch caught the last slide part
// way, and slides home. Same timing as the big tile, so the two move as one.
export function slideRow(tiles: Element[], dir: 1 | -1, step: number, fromX: number): gsap.core.Tween {
  const { duration } = TILE_SLIDE;
  return gsap.fromTo(tiles, { x: fromX + dir * step }, { x: 0, duration, ease, clearProps: "transform" });
}

// Where a tile is in its slide right now, so a cut-short slide goes on from there.
export const slidPercent = (tile: Element | null): number => (tile ? Number(gsap.getProperty(tile, "yPercent")) || 0 : 0);

// Where a small tile is in the row's slide right now.
export const slidX = (tile: Element | undefined): number => (tile ? Number(gsap.getProperty(tile, "x")) || 0 : 0);
