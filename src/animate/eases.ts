import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { EASE } from "../design/motion";

gsap.registerPlugin(CustomEase);

// A CSS cubic-bézier from the motion library as a GSAP ease. One ease per curve, so every motion that names the same
// points gets the same ease.
const made = new Map<string, gsap.EaseFunction>();
export function bezierEase([x1, y1, x2, y2]: readonly number[]): gsap.EaseFunction {
  const name = `bezier-${x1}-${y1}-${x2}-${y2}`;
  const known = made.get(name);
  if (known) return known;
  const ease = CustomEase.create(name, `M0,0 C${x1},${y1} ${x2},${y2} 1,1`);
  made.set(name, ease);
  return ease;
}

// The library's arriving curve: quick to arrive, no overshoot.
export const arriveEase = bezierEase(EASE.arrive);
