import type { Stir } from "../animate/water";
import { DRAIN_GLIDE, DRAIN_HOLD_MS, DRAIN_NOTCHES, DRAIN_PAUSE_MS, DRAIN_REFILL_MS, WATER } from "../design/motion";

// The drain gauge (#200039655), kept apart from any screen so the R1 and the Flip — and Accept (#200039656) — share it.
// level: 0 = full of colour, 1 = drained. A notch down drains one share; held, it drains over the hold time. Turned
// up, it fills a share back; stopped (after a pause) or let go, it fills back over the refill time. Once drained it
// is done and stays so until a reset.
// idleMs: how long since the last notch, so a pause between notches is not yet a stop.
// drawn (#200039672): where the colour is drawn. A notch moves level — where it is going, which alone decides done —
// and drawn follows it as a spring (speed), frame by frame; a hold or a refill moves both alike, so the Flip's hold is
// drawn as it is. Once done it keeps flowing out until it is all gone, and stops there. On the way it may slosh a
// little past level.
// stir (#200039983): what moved the colour last, and how many times it has — the R1's water kicks its surface for each.
export type Drain = { level: number; drawn: number; speed: number; holding: boolean; idleMs: number; done: boolean; stir: Stir };
export type DrainEvent = { type: "notch"; dir: 1 | -1 } | { type: "hold" } | { type: "release" } | { type: "tick"; ms: number } | { type: "reset" };

export const FULL: Drain = { level: 0, drawn: 0, speed: 0, holding: false, idleMs: 0, done: false, stir: { count: 0, by: null } };

// A tiny tolerance, so shares that add up to 1 in floating point still count as drained.
const EPSILON = 1e-9;

function at(state: Drain, level: number): Drain {
  if (level >= 1 - EPSILON) return { ...state, level: 1, holding: false, done: true };
  return { ...state, level: Math.max(0, level) };
}

// Close enough to rest: drawn sits on level and stops.
const AT_REST = { gap: 1e-4, speed: 1e-2 };

// One frame of the spring that pulls drawn toward level.
function glide(state: Drain, ms: number): Drain {
  const seconds = ms / 1000;
  const gap = state.level - state.drawn;
  if (Math.abs(gap) < AT_REST.gap && Math.abs(state.speed) < AT_REST.speed) return { ...state, drawn: state.level, speed: 0 };
  const speed = state.speed + (DRAIN_GLIDE.stiffness * gap - DRAIN_GLIDE.damping * state.speed) * seconds;
  return { ...state, drawn: state.drawn + speed * seconds, speed };
}

// Once done the colour flows out and stays out: no slosh back up into an empty card.
function pourOut(state: Drain, ms: number): Drain {
  const next = glide(state, ms);
  return next.drawn >= 1 ? { ...next, drawn: 1, speed: 0 } : next;
}

// A hold or a refill moves the colour on its own: drawn moves with level, and the spring finishes any notch left.
function moveOn(state: Drain, next: Drain, ms: number): Drain {
  return glide({ ...next, drawn: state.drawn + (next.level - state.level) }, ms);
}

const stirred = (state: Drain, by: Stir["by"]): Drain => ({ ...state, stir: { count: state.stir.count + 1, by } });

// How it fills back once stopped, one frame of ms, idleMs on from the pause.
type Refill = (state: Drain, idleMs: number, ms: number) => Drain;

// The gauge's own: back in DRAIN_REFILL_MS, drawn moving with level.
const inRefillTime: Refill = (state, idleMs, ms) => moveOn(state, at({ ...state, idleMs }, state.level - ms / DRAIN_REFILL_MS), ms);

// The R1's water (#200039983): drawn rises as a spring toward full, slowing as it nears the top, and level rises with
// it — so a notch on the way drains from where the water is.
const asWater: Refill = (state, idleMs, ms) => {
  const seconds = ms / 1000;
  const speed = state.speed + (-WATER.refill.stiffness * state.drawn - WATER.refill.damping * state.speed) * seconds;
  const drawn = state.drawn + speed * seconds;
  if (Math.abs(drawn) < AT_REST.gap && Math.abs(speed) < AT_REST.speed) return { ...state, idleMs, level: 0, drawn: 0, speed: 0 };
  return { ...state, idleMs, drawn, speed, level: Math.max(0, Math.min(state.level, drawn)) };
};

function drainer(refill: Refill) {
  return (state: Drain, event: DrainEvent): Drain => {
    if (event.type === "reset") return FULL;
    if (state.done) return event.type === "tick" ? pourOut(state, event.ms) : state;
    switch (event.type) {
      case "notch": {
        const next = at({ ...state, idleMs: 0 }, state.level + event.dir / DRAIN_NOTCHES);
        return next.level === state.level ? next : stirred(next, event.dir === 1 ? "down" : "up");
      }
      case "hold":
        return { ...state, holding: true };
      case "release":
        return { ...state, holding: false, idleMs: DRAIN_PAUSE_MS };
      case "tick": {
        if (state.holding) return moveOn(state, at(state, state.level + event.ms / DRAIN_HOLD_MS), event.ms);
        const idleMs = state.idleMs + event.ms;
        if (idleMs <= DRAIN_PAUSE_MS) return glide({ ...state, idleMs }, event.ms);
        return refill(state.idleMs <= DRAIN_PAUSE_MS && state.level > 0 ? stirred(state, "refill") : state, idleMs, event.ms);
      }
    }
  };
}

export const drain = drainer(inRefillTime);
// The R1's water card (#200039983): it fills back as water does.
export const waterDrain = drainer(asWater);
