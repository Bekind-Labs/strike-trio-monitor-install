import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { arriveParts } from "../animate/hand-over";
import { partsOf } from "./use-hand-over";

// A new next action arrives as the hand-over's parts do (#200039572, #200039571): the bottom half's parts slide down
// from above into place, and nothing there can be pressed until they are. Only a change moves. The same action said
// again on the next poll keeps its key, so nothing runs; what was there when the panel opened, and what comes with a
// product handing over (that moves on its own), arrive with no product before them or with a new one.
// arriving is the key of the action shown, or undefined; product is the one the bottom half is about.
export function useArrival(arriving: string | undefined, product: string, body: RefObject<HTMLElement | null>) {
  const [moving, setMoving] = useState(false);
  const productBefore = useRef<string | null>(null);
  useLayoutEffect(() => {
    const before = productBefore.current;
    productBefore.current = product;
    if (before !== product || arriving === undefined) return;
    setMoving(true);
    const timeline = arriveParts(partsOf(body.current), () => setMoving(false));
    return () => {
      timeline.kill();
      setMoving(false);
    };
  }, [arriving, product, body]);
  return moving;
}
