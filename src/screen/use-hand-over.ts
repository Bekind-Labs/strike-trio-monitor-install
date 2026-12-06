import { useEffect, useLayoutEffect, useReducer, useRef, type RefObject } from "react";
import { arriveParts, leaveParts } from "../animate/hand-over";
import { handOver, handOverStart } from "./hand-over";

// The bottom half hands over when the product on top changes (#200039571). showing is the product the bottom half is
// about — the old one until its parts have left; changing holds the bottom half inert until the new parts are in
// place, so a button still arriving cannot be pressed. The parts are what the body shows: its main place, and each
// quiet line under it.
export const partsOf = (body: HTMLElement | null): Element[] =>
  body ? [...body.querySelectorAll(":scope > :not(.actions-quiet), :scope > .actions-quiet > *")] : [];

export function useHandOver(shown: string, body: RefObject<HTMLElement | null>) {
  const [state, dispatch] = useReducer(handOver, shown, handOverStart);
  useEffect(() => dispatch({ type: "shown", product: shown }), [shown]);

  // A side starts as its phase begins — before paint, so arriving parts never flash in place first. A new phase kills
  // the side that was playing; leaving goes on from wherever the parts were caught.
  const playing = useRef<ReturnType<typeof leaveParts> | null>(null);
  useLayoutEffect(() => {
    if (state.phase === "leaving") playing.current = leaveParts(partsOf(body.current), () => dispatch({ type: "left" }));
    if (state.phase === "arriving") playing.current = arriveParts(partsOf(body.current), () => dispatch({ type: "arrived" }));
    return () => {
      playing.current?.kill();
      playing.current = null;
    };
  }, [state.phase, state.showing, body]);

  return { showing: state.showing, changing: state.phase !== "still" };
}
