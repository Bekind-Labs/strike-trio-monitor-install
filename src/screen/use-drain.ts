import { useEffect, useMemo, useReducer, useRef } from "react";
import { prefersReducedMotion } from "../animate/preferences";
import { DRAIN_FRAME_MS } from "../design/motion";
import { drain, FULL } from "./drain";

// The drain gauge on a screen (#200039655): one frame at a time while it is held or has colour to fill back, and
// onDrained once when the colour is gone. The R1 turns it with notches, the Flip holds it.
// level: where the colour is going — the count. drawn (#200039672): where it is drawn, gliding after the notches; with
// reduced motion it is level. poured: done, and the colour has finished flowing out.
export function useDrain(onDrained: () => void) {
  const [state, dispatch] = useReducer(drain, FULL);
  const drained = useRef(onDrained);
  useEffect(() => {
    drained.current = onDrained;
  });

  const glide = !prefersReducedMotion();
  const drawn = glide ? Math.min(1, Math.max(0, state.drawn)) : state.level;
  const gliding = glide && (state.drawn !== state.level || state.speed !== 0);
  const moving = (!state.done && (state.holding || state.level > 0)) || gliding;
  useEffect(() => {
    if (!moving) return;
    const frame = setInterval(() => dispatch({ type: "tick", ms: DRAIN_FRAME_MS }), DRAIN_FRAME_MS);
    return () => clearInterval(frame);
  }, [moving]);

  useEffect(() => {
    if (state.done) drained.current();
  }, [state.done]);

  // dispatch never changes, so neither do these: a listener that uses them need not be added again.
  const moves = useMemo(
    () => ({
      notch: (dir: 1 | -1) => dispatch({ type: "notch", dir }),
      hold: () => dispatch({ type: "hold" }),
      release: () => dispatch({ type: "release" }),
      reset: () => dispatch({ type: "reset" }),
    }),
    [],
  );
  return { level: state.level, drawn, holding: state.holding, done: state.done, poured: state.done && !gliding, ...moves };
}
