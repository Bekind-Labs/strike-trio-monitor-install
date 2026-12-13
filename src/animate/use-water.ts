import { useEffect, useRef, type RefObject } from "react";
import { feel, type MotionReading } from "./lean";
import { calmWater, isStill, kickNotch, kickRefill, stepWater, surface, type Stir } from "./water";

// The R1's drain card is water (#200039983): this runs the water on the colour's element, one animation frame at a time,
// and writes its surface straight onto the element's clip — no render a frame. It runs only while the water moves or the
// level is still gliding, and stops once both are at rest: no frame is drawn on a card at rest. Back at rest and full,
// it takes its clip off, so the card is the plain card the stylesheet cuts (DrainGauge.css).
// flow: the gauge's — drawn, where the colour is drawn (0 full, 1 drained); stir, what moved it last: a notch down or up
// kicks the surface, the start of a refill swings it. Absent, there is no water: the stylesheet's straight cut, as on
// the Flip and with reduced motion.
// The R1 in the hand (#200039984): while the water is on it listens to the motion sensor, and only then — the surface
// leans to stay level with the world and swings on a sideways jolt. Held tilted and still, it rests leaning: its clip
// stays on, no frame is drawn.
export type Flow = { drawn: number; stir: Stir };

export function useWater(colour: RefObject<HTMLElement | null>, flow: Flow | undefined) {
  const water = useRef(calmWater());
  const latest = useRef(flow);
  const loop = useRef<{ frame: number; last: number | null; drawn: number } | null>(null);
  const on = flow !== undefined;

  useEffect(() => {
    latest.current = flow;
  });

  const wake = useRef(() => {});
  useEffect(() => {
    const el = colour.current;
    if (!on || !el) return;
    // One frame: step the water, draw it, and stop once it and the level are at rest.
    const frame = (time: number) => {
      const running = loop.current;
      const now = latest.current;
      if (!running || !now) return;
      const width = el.clientWidth;
      stepWater(water.current, running.last === null ? 1 / 60 : (time - running.last) / 1000, width);
      running.last = time;
      const still = isStill(water.current, width);
      el.style.clipPath = still && now.drawn === 0 && water.current.lean === 0 ? "" : surface(water.current, now.drawn, width, el.clientHeight);
      if (still && now.drawn === running.drawn) loop.current = null;
      else running.frame = requestAnimationFrame(frame);
      running.drawn = now.drawn;
    };
    wake.current = () => {
      if (loop.current) return;
      loop.current = { frame: requestAnimationFrame(frame), last: null, drawn: latest.current?.drawn ?? 0 };
    };
    const onMotion = (event: Event) => {
      if (feel(water.current, event as unknown as MotionReading)) wake.current();
    };
    window.addEventListener("devicemotion", onMotion);
    return () => {
      window.removeEventListener("devicemotion", onMotion);
      if (loop.current) cancelAnimationFrame(loop.current.frame);
      loop.current = null;
      wake.current = () => {};
      el.style.clipPath = "";
    };
  }, [on, colour]);

  // Each new stir kicks the water once. A reset starts the count again: nothing to kick.
  const stir = flow?.stir;
  const kicked = useRef(stir?.count ?? 0);
  useEffect(() => {
    if (!stir) return;
    const fresh = stir.count > kicked.current;
    kicked.current = stir.count;
    if (!fresh || stir.by === null) return;
    if (stir.by === "refill") kickRefill(water.current);
    else kickNotch(water.current, stir.by === "down" ? 1 : -1);
    wake.current();
  }, [stir]);

  // The level gliding on its own redraws the surface; a card just opened at rest draws nothing.
  const drawn = flow?.drawn;
  const lastDrawn = useRef(drawn);
  useEffect(() => {
    const from = lastDrawn.current;
    lastDrawn.current = drawn;
    if (drawn !== undefined && drawn !== from) wake.current();
  }, [drawn]);
}
