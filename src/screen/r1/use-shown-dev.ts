import { useEffect, useState } from "react";
import { buzz } from "../../design/haptics";
import type { Stop, Track } from "../../monitor/types";
import { devOf } from "../dev-key";
import { shownTrackOf } from "../shown-track";

const WHEEL_STEP: Record<string, 1 | -1> = { ArrowDown: 1, ArrowUp: -1 };

// One notch that moved the big tile (#200039672): the Dev it left, and which way the wheel turned. A new object each
// notch, so two notches from the same Dev are two turns.
export type WheelTurn = { from: string; dir: 1 | -1 };

// The Dev in the R1's big tile (#200039623). The wheel (ArrowUp / ArrowDown, one per notch) moves it through the
// tracks in the runner's order — products in turn, Devs in turn within each — wrapping at both ends. Nothing else
// moves it (#200039693): when the panel opens, or its Dev has gone, shownTrackOf picks once; a later stop or next
// action is told on its small tile and in the header, and the big tile stays where I put it.
// held: the Dev the R1 asks about before a merge or a decline (#200039624). It stays in the big tile until the ask is
// done or cancelled, and the wheel is the ask's to cancel, not this hook's to move.
// choose: a small tile tapped (#200039671) chooses its Dev as a turn of the wheel would — not while held.
// A notch that moves it gives the R1's short buzz (#200039836).
// turn: the last notch that moved it, for the tile to slide (#200039672); a tap does not slide it.
export function useShownDev(
  tracks: Track[],
  stops: Stop[],
  nextActions: { product: string; dev: string }[],
  held?: string,
): { shown: Track | undefined; choose: (dev: string) => void; turn: WheelTurn | undefined } {
  const [chosen, setChosen] = useState<string>();
  const [turn, setTurn] = useState<WheelTurn>();
  const kept = tracks.find((track) => devOf(track) === (held ?? chosen));
  const opening = kept ? undefined : shownTrackOf(tracks, stops, nextActions);
  const shown = kept ?? opening;
  // Picked once and held at once (React's "adjusting state when a prop changes"), so a wait that comes later does not
  // move it.
  if (opening && devOf(opening) !== chosen) setChosen(devOf(opening));

  // A held Dev stays in the big tile once it is let go (preview feedback on #200039657: after a merge). Adjusted while
  // rendering, as React advises for state that follows a prop.
  const [lastHeld, setLastHeld] = useState(held);
  if (held !== lastHeld) {
    setLastHeld(held);
    if (held !== undefined) setChosen(held);
  }

  const order = tracks.map(devOf);
  const at = shown ? order.indexOf(devOf(shown)) : -1;
  const orderKey = order.join("\n");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const step = WHEEL_STEP[event.key];
      if (held !== undefined || step === undefined || order.length === 0) return;
      event.preventDefault();
      const next = order[(at + step + order.length) % order.length];
      setChosen(next);
      if (next === order[at]) return;
      buzz("tick");
      setTurn({ from: order[at], dir: step });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // orderKey stands for order.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderKey, at, held]);

  const choose = (dev: string) => {
    if (held === undefined) setChosen(dev);
  };
  return { shown, choose, turn };
}
