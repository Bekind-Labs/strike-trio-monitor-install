import { useEffect, useState } from "react";
import { buzz } from "../../design/haptics";
import { DRAIN_PAUSE_MS } from "../../design/motion";
import { devOf } from "../dev-key";
import type { ActionResponse } from "../../monitor/wire";
import { useDrain } from "../use-drain";
import { prefersReducedMotion } from "../../animate/preferences";
import { drain, waterDrain } from "../drain";

const WHEEL_STEP: Record<string, 1 | -1> = { ArrowDown: 1, ArrowUp: -1 };

// The R1's merge card (#200039655): a tap on the bar opens it full of the Dev's colour; while it is open the wheel
// only drains it (down) or fills it (up). Drained, it runs the merge through the same call as the bar, and "MERGED"
// plays over the drained card at once (#200039657) — merged is that action until it has played (over). If the Mac
// refuses, MERGED stops and the bar says why. It closes on the strip above it, or when the merge is no longer pending.
// settling: once MERGED is over, the merged Dev while the wheel is still turning from the drain — its notches are
// dropped until the wheel has been still for DRAIN_PAUSE_MS, so the big tile does not run on to another Dev
// (preview feedback on #200039657).
// Each notch gives the R1's short buzz, and the last one the heavy buzz as the action goes to the Mac (#200039836).
// The merge runs on the wheel's last notch; MERGED waits for the colour to finish flowing out (poured, #200039672).
// start: the bar's run, answering what the Mac said (undefined when nothing could run).
// The colour is water (#200039983): stopped, it fills back as water does — with reduced motion, in the gauge's own time.
// The same card drains an Accept (#200039656): items are what can be drained, keyOf names one across polls.
export function useDrainCard<T extends { product: string; dev: string }>(items: T[], keyOf: (item: T) => string, start: (item: T) => Promise<ActionResponse | undefined>) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [merged, setMerged] = useState<T | null>(null);
  const [settling, setSettling] = useState<string | null>(null);
  const card = openId === null ? undefined : items.find((item) => keyOf(item) === openId);

  const { level, drawn, poured, stir, notch, reset } = useDrain(async () => {
    if (!card) return;
    buzz("heavy");
    setMerged(card);
    setOpenId(null);
    const reply = await start(card);
    if (!reply?.ok) setMerged(null);
  }, prefersReducedMotion() ? drain : waterDrain);

  useEffect(() => {
    if (!card) return;
    const onKey = (event: KeyboardEvent) => {
      const dir = WHEEL_STEP[event.key];
      if (dir === undefined) return;
      event.preventDefault();
      buzz("tick");
      notch(dir);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card, notch]);

  useEffect(() => {
    if (settling === null) return;
    const still = () => setTimeout(() => setSettling(null), DRAIN_PAUSE_MS);
    let quiet = still();
    const onKey = (event: KeyboardEvent) => {
      if (WHEEL_STEP[event.key] === undefined) return;
      event.preventDefault();
      clearTimeout(quiet);
      quiet = still();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(quiet);
      window.removeEventListener("keydown", onKey);
    };
  }, [settling]);

  return {
    card,
    merged,
    settling,
    over: () => {
      if (merged) setSettling(devOf(merged));
      setMerged(null);
    },
    level,
    drawn,
    poured,
    stir,
    open: (item: T) => (reset(), setOpenId(keyOf(item))),
    close: () => (reset(), setOpenId(null)),
  };
}
