import { useEffect, useState } from "react";
import type { NextAction } from "../../monitor/types";
import { SECOND_TICK_MS } from "../use-clock";

// How long the R1 waits for the second tap before a merge or a decline (#200039624).
export const ASK_SECONDS = 5;

const WHEEL_KEYS = new Set(["ArrowUp", "ArrowDown"]);

// The R1 asking once more before a merge or a decline (#200039624). It counts down from 5 and cancels at 0, on a
// turn of the wheel, or when its action is no longer pending on the Mac (run from the phone, or replaced).
export function useAsk(nextActions: NextAction[]) {
  const [ask, setAsk] = useState<{ id: string; left: number } | null>(null);
  const asking = ask ? nextActions.find((action) => action.id === ask.id) : undefined;
  const cancel = () => setAsk(null);

  useEffect(() => {
    if (!asking) return;
    const tick = setInterval(() => setAsk((now) => (now && now.left > 1 ? { ...now, left: now.left - 1 } : null)), SECOND_TICK_MS);
    const onKey = (event: KeyboardEvent) => {
      if (!WHEEL_KEYS.has(event.key)) return;
      event.preventDefault();
      setAsk(null);
    };
    window.addEventListener("keydown", onKey);
    return () => (clearInterval(tick), window.removeEventListener("keydown", onKey));
  }, [asking]);

  return { asking, left: ask?.left ?? ASK_SECONDS, start: (action: NextAction) => setAsk({ id: action.id, left: ASK_SECONDS }), cancel };
}
