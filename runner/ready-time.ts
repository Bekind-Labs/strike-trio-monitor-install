// When a Dev's ready ran for its current story (#200039665), for a Developing card's time. ready-<dev>.command writes
// <repo>/.strike-trio/ran/<dev>.json as it starts (approve-and-merge and decline write the same file). The file names
// no story, so it counts only when ready ran after the Dev's track last changed: assigning a story writes the track,
// and ready starts the Dev on the story already there. Anything else is unknown, and the card shows no time rather
// than a wrong one. Small local files, read on each poll like the track itself.
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ReadyAt, ReadyStopped, Where } from "./tracks.ts";
import { READY_STOP_WORDS, readReadyStop } from "../commands/lib/ready-stopped.mjs";

const SECOND_MS = 1000;

function readRan(repo: string, dev: string): { command?: unknown; at?: unknown } | null {
  try {
    return JSON.parse(readFileSync(join(repo, ".strike-trio", "ran", `${dev}.json`), "utf8")) as { command?: unknown; at?: unknown };
  } catch {
    return null; // No ran file yet, or one we cannot read.
  }
}

function trackChangedAt(repo: string, dev: string): number | null {
  try {
    return statSync(join(repo, "documents", "tracks", `dev-${dev}.md`)).mtimeMs;
  } catch {
    return null;
  }
}

export const readyAt: ReadyAt = ({ repo, dev }) => {
  const ran = readRan(repo, dev);
  if (ran?.command !== `ready-${dev}.command` || typeof ran.at !== "string") return null;
  const at = Date.parse(ran.at);
  const assigned = trackChangedAt(repo, dev);
  if (assigned === null) return null;
  // The ran file keeps whole seconds: a ready in the same second as the assignment still counts. An unreadable
  // time (NaN) is never at or after it.
  return at >= Math.floor(assigned / SECOND_MS) * SECOND_MS ? at : null;
};

// How long ready may take, from a press on the panel, to write its ran file — Terminal opening (#200039764).
export const PRESS_TO_RAN_MS = 60_000;
// When the Dev's ready was pressed on the panel (ms since epoch), or null when it was not.
export type PressedAt = (where: Where) => number | null;
// A ready pressed on the panel counts from the press (#200039764): the runner knows it at once, before ready writes its
// ran file. That ran file, in whole seconds, belongs to the press when it comes within PRESS_TO_RAN_MS; one later is a
// ready run again from Finder, and counts from itself. A press from before the story was assigned was for another.
export const createReadyAt =
  (pressedAt: PressedAt): ReadyAt =>
  (where) => {
    const ran = readyAt(where);
    const assigned = trackChangedAt(where.repo, where.dev);
    const press = pressedAt(where);
    if (press === null || assigned === null || press < assigned) return ran;
    return ran !== null && ran - press > PRESS_TO_RAN_MS ? ran : press;
  };

// Why the Dev's ready stopped on its current story (#200039707), in the panel's words — null when it did not, or when
// the Dev ran any command after the stop (a later ready clears the record, approve-and-merge and decline move on).
// ready writes the ran file first and the stop after it, both in whole seconds or finer.
export const readyStopped: ReadyStopped = ({ repo, dev }, storyId) => {
  const stop = readReadyStop(repo, dev);
  if (stop === null || stop.story !== storyId) return null;
  const ranAt = Date.parse(String(readRan(repo, dev)?.at ?? ""));
  if (!Number.isNaN(ranAt) && stop.at < Math.floor(ranAt / SECOND_MS) * SECOND_MS) return null;
  return READY_STOP_WORDS[stop.reason] ?? null;
};
