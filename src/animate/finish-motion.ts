import gsap from "gsap";

// For tests (#200039657): no test waits on motion. This jumps every animation that is playing to its end, so what
// happens when it is over happens now.
export function finishMotion(): void {
  gsap.exportRoot({}, true).progress(1);
}
