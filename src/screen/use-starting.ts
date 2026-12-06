import { useState } from "react";
import type { NextAction, Track } from "../monitor/types";
import { STAGE_DEVELOPING, STAGE_READY_STOPPED, STAGE_START_FAILED, STAGE_STARTING } from "../monitor/wire";
import { devOf } from "./dev-key";

// A ready the Mac opened from this phone (#200039685), said until its Dev has started: the next action leaves the
// pending list the moment it runs, but the Dev takes a while to come up.
export type Starting = { product: string; dev: string; story: number | null };

// The stages after which the card itself says what the ready did: Starting and Start failed (#200039673), Ready stopped
// (#200039707), Developing.
const STARTED_STAGES: readonly string[] = [STAGE_STARTING, STAGE_START_FAILED, STAGE_READY_STOPPED, STAGE_DEVELOPING];
const hasStarted = (tracks: Track[], who: Starting) => tracks.some((track) => devOf(track) === devOf(who) && STARTED_STAGES.includes(track.stage));

export function useStarting(tracks: Track[]) {
  const [starting, setStarting] = useState<Starting[]>([]);
  // Forgotten once started, so a later story assigned to the same Dev does not bring the line back. Adjusted while
  // rendering, as React advises for state that follows props.
  const stillStarting = starting.filter((who) => !hasStarted(tracks, who));
  if (stillStarting.length !== starting.length) setStarting(stillStarting);
  return {
    starting: stillStarting,
    start: ({ product, dev, story }: NextAction) => setStarting((list) => [...list.filter((who) => devOf(who) !== devOf({ product, dev })), { product, dev, story }]),
  };
}
