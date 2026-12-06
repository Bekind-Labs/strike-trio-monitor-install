import { useEffect, useLayoutEffect, useReducer, useRef } from "react";

// A card that gives way only when it actually does not fit (preview feedback on f4b7baa, #200039728): heights worked
// out ahead from tokens did not match the phone's real layout. The card measures itself before it is painted and
// steps down one level at a time — each level drops one more thing, in the stylesheet, keyed on data-give-way — while
// its content overflows, up to steps. It starts again from nothing dropped when its size changes, when what it shows
// changes, and when the fonts finish loading (text first laid out in the fallback font).
// on: false where the card has nothing to drop. shows: what it holds, as text — a change measures again.
type Fit = { level: number; measured: number };
// overflows at: the level the measure was taken at — React may run the measure twice for one level.
type Step = { type: "overflows"; at: number; steps: number } | { type: "again" };

function fit(state: Fit, step: Step): Fit {
  if (step.type === "again") return { level: 0, measured: state.measured + 1 };
  return state.level === step.at && state.level < step.steps ? { ...state, level: state.level + 1 } : state;
}

export function useGiveWay<T extends HTMLElement>(steps: number, on: boolean, shows: string) {
  const ref = useRef<T>(null);
  const [state, dispatch] = useReducer(fit, { level: 0, measured: 0 });

  const shown = useRef(shows);
  useLayoutEffect(() => {
    if (shown.current === shows) return;
    shown.current = shows;
    dispatch({ type: "again" });
  }, [shows]);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!on || !box || box.scrollHeight <= box.clientHeight + 1) return;
    dispatch({ type: "overflows", at: state.level, steps });
  }, [on, steps, state]);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!on || !box || typeof ResizeObserver === "undefined") return;
    let last = box.clientHeight;
    const watch = new ResizeObserver(() => {
      if (box.clientHeight === last) return;
      last = box.clientHeight;
      dispatch({ type: "again" });
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, [on]);

  useEffect(() => {
    const fonts = document.fonts as EventTarget | undefined;
    if (!on || !fonts?.addEventListener) return;
    const again = () => dispatch({ type: "again" });
    fonts.addEventListener("loadingdone", again);
    return () => fonts.removeEventListener("loadingdone", again);
  }, [on]);

  return { ref, level: on ? state.level : 0 };
}

// For data-give-way: every step up to the level ("1 2 3"), so the stylesheet keys each step on its own number
// ([data-give-way~="2"]) and a step keeps what the steps before it dropped.
export function stepsTaken(level: number): string {
  return Array.from({ length: level }, (_, i) => i + 1).join(" ");
}
