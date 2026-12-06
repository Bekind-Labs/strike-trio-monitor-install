import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { DONE } from "../design/motion";
import { prefersReducedMotion } from "./preferences";

gsap.registerPlugin(CustomEase);

// The calm done moment once the colour has drained (#200039701), the canvas's timeline with its numbers in DONE.
// Choreographed motion goes through here (src/animate); a component hands over the elements and is told when it is
// over. The check is an SVG path with pathLength="1", so drawing it needs no measuring.
export type DoneParts = {
  leaving: Element; // the drained card, everything on it — it goes as one piece
  drop: Element; // sits on the check's first point
  word: Element;
  meta: Element; // the check and who it was for
  who: Element | NodeListOf<Element>; // who it was for, and the R1's line under it (#200039698)
  check: Element;
};

const { card, word, drop, check, who, away, fade } = DONE;
const bezier = ([x1, y1, x2, y2]: readonly number[]) => CustomEase.create(`done-${x1}-${y1}-${x2}-${y2}`, `M0,0 C${x1},${y1} ${x2},${y2} 1,1`);
const ease = { arrive: bezier(DONE.ease.arrive), fade: bezier(DONE.ease.fade) };

export function playDone(parts: DoneParts, onDone: () => void): gsap.core.Timeline {
  gsap.set(parts.check, { strokeDasharray: 1, strokeDashoffset: 1 });
  gsap.set(parts.drop, { opacity: 0, scale: 0 });
  return prefersReducedMotion() ? fadeOnly(parts, onDone) : withMotion(parts, onDone);
}

function fadeOnly(parts: DoneParts, onDone: () => void): gsap.core.Timeline {
  gsap.set(parts.who, { opacity: 1 });
  return gsap
    .timeline({ onComplete: onDone })
    .to(parts.leaving, { opacity: 0, duration: fade.out })
    .set(parts.check, { strokeDashoffset: 0 })
    .fromTo([parts.word, parts.meta], { opacity: 0 }, { opacity: 1, duration: fade.in })
    .to([parts.word, parts.meta], { opacity: 0, duration: fade.away, delay: fade.read });
}

function withMotion(parts: DoneParts, onDone: () => void): gsap.core.Timeline {
  gsap.set(parts.word, { opacity: 0, scale: word.fromScale });
  gsap.set(parts.who, { opacity: 0 });
  gsap.set(parts.meta, { opacity: 1 });

  return (
    gsap
      .timeline({ onComplete: onDone })
      // The drained card fades out as one piece.
      .to(parts.leaving, { opacity: 0, duration: card.out, ease: ease.fade }, card.at)
      // The word fades in from 92% to its own size, no overshoot.
      .to(parts.word, { opacity: 1, scale: 1, duration: word.in, ease: ease.arrive }, word.at)
      // One drop grows on the check's first point, then gathers into it and is gone as the check draws out of it.
      .to(parts.drop, { opacity: 1, scale: 1, duration: drop.grow, ease: ease.arrive }, drop.at)
      .to(parts.drop, { scale: drop.gatherTo, duration: drop.gather, ease: ease.arrive }, ">")
      .to(parts.drop, { opacity: 0, duration: drop.gone, ease: "none" }, ">")
      .to(parts.check, { strokeDashoffset: 0, duration: check.draw, ease: ease.arrive }, check.at)
      .to(parts.who, { opacity: 1, duration: who.in, ease: ease.fade }, who.at)
      // A moment to read it, then everything fades out together.
      .to([parts.word, parts.meta], { opacity: 0, duration: away.out, ease: ease.fade }, away.at)
  );
}
