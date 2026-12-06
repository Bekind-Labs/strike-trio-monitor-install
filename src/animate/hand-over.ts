import gsap from "gsap";
import { HAND_OVER } from "../design/motion";
import { prefersReducedMotion } from "./preferences";

// The bottom half's hand-over on a swipe (#200039571), its numbers in HAND_OVER. leaveParts slides the shown parts
// down and out one after another from wherever they are (an arrival cut short leaves from there); arriveParts waits a
// short pause and slides the next parts down from above into place one after another. Reduced motion crossfades.
// Each says when its side is over — at once when there is nothing to move.
const { leave, pause, settle, stagger, spread, travel, ease, fade } = HAND_OVER;

// One after another, but never adding up to more than spread, however many parts there are.
const staggerFor = (parts: Element[]) => Math.min(stagger, spread / Math.max(1, parts.length - 1));

export function leaveParts(parts: Element[], onDone: () => void): gsap.core.Timeline {
  if (parts.length === 0) return nothingToMove(onDone);
  const timeline = gsap.timeline({ onComplete: onDone });
  return prefersReducedMotion()
    ? timeline.to(parts, { opacity: 0, duration: fade.out })
    : timeline.to(parts, { y: travel, opacity: 0, duration: leave, ease: ease.leave, stagger: staggerFor(parts) });
}

export function arriveParts(parts: Element[], onDone: () => void): gsap.core.Timeline {
  if (parts.length === 0) return nothingToMove(onDone);
  const timeline = gsap.timeline({ onComplete: onDone });
  return prefersReducedMotion()
    ? timeline.fromTo(parts, { opacity: 0 }, { opacity: 1, duration: fade.in, clearProps: "opacity" })
    : timeline.fromTo(parts, { y: -travel, opacity: 0 }, { y: 0, opacity: 1, duration: settle, ease: ease.settle, stagger: staggerFor(parts), clearProps: "transform,opacity" }, pause);
}

// An empty timeline would still complete on the next tick: say it is over now, once, and hand back one with no callback.
function nothingToMove(onDone: () => void): gsap.core.Timeline {
  onDone();
  return gsap.timeline();
}
