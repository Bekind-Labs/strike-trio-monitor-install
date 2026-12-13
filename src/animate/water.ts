import { WATER } from "../design/motion";

// The R1's drain card is water (#200039983), from the canvas's R1LiquidSlosh board. Only the surface lives here — where
// the level is drawn is the drain gauge's (DRAIN_GLIDE). h and v: each point's height above the mean surface and its
// speed, px; tilt and tiltSpeed: the whole surface's slope, as one; brim: how far below the top edge the full water sits
// while it moves, px. side: where the next notch kicks — each notch kicks the other side than the one before it.
// lean (#200039984): where the whole surface comes to rest — the slope, px down per px right, that keeps it level with
// the world while the R1 is held tilted; 0 on the desk.
// It changes in place, one frame at a time: a frame must not allocate on the R1.
// What moved the colour last, and how many times it has (#200039983): a notch down or up, or the start of a refill.
// The drain gauge counts them; the water kicks its surface for each.
export type Stir = { count: number; by: "down" | "up" | "refill" | null };

export type Water = { h: Float64Array; v: Float64Array; tilt: number; tiltSpeed: number; lean: number; brim: number; brimSpeed: number; side: 1 | -1 };

export const calmWater = (): Water => ({ h: new Float64Array(WATER.points), v: new Float64Array(WATER.points), tilt: 0, tiltSpeed: 0, lean: 0, brim: 0, brimSpeed: 0, side: 1 });

const SLOSH_OMEGA = 2 * Math.PI * WATER.sloshHz;

// A push on the points around at (0 left, 1 right), fading out over width either side.
function push(water: Water, at: number, amount: number, width: number) {
  const last = water.h.length - 1;
  for (let i = 0; i <= last; i++) water.v[i] += amount * Math.exp(-((i / last - at) ** 2) / (2 * width * width));
}

// dir 1: the wheel turned down, the level dropped; -1: up, it rose.
export function kickNotch(water: Water, dir: 1 | -1): void {
  water.side = water.side === 1 ? -1 : 1;
  push(water, 0.5 + water.side * WATER.notchAt, dir * WATER.notchKick, WATER.notchWidth);
  water.tiltSpeed += water.side * WATER.sloshKick;
}

// Stopped, it fills back: the surface swings harder than a notch, both ends kicked.
export function kickRefill(water: Water): void {
  water.tiltSpeed += water.side * WATER.sloshKick * WATER.refillSlosh;
  push(water, 0.5 - WATER.refillAt, -WATER.notchKick * WATER.refillKick, WATER.refillWidth);
  push(water, 0.5 + WATER.refillAt, -WATER.notchKick * WATER.refillKick, WATER.refillWidth);
}

// The R1 in the hand (#200039984): the surface comes to rest on lean.
export function leanWater(water: Water, lean: number): void {
  water.lean = lean;
}

// A sideways jolt swings the whole surface: speed adds to its slope's.
export function joltWater(water: Water, speed: number): void {
  water.tiltSpeed += speed;
}

// The most any point stands off the flat surface, px — the brim sinks for it; how far it stands off where it comes to
// rest (lean), px, and the fastest it moves, px a second.
function reach(water: Water, width: number) {
  const last = water.h.length - 1;
  let off = 0;
  let moving = 0;
  let speed = 0;
  for (let i = 0; i <= last; i++) {
    const across = (width * i) / last - width / 2;
    off = Math.max(off, Math.abs(water.tilt * across + water.h[i]));
    moving = Math.max(moving, Math.abs((water.tilt - water.lean) * across + water.h[i]));
    speed = Math.max(speed, Math.abs(water.tiltSpeed * across + water.v[i]));
  }
  return { off, moving, speed };
}

// How far below the top edge the brim sits for a surface standing off px: just enough for its crests to show.
const brimFor = (off: number) => Math.min(WATER.brimPx, off * WATER.brimReach);
// Where the brim rests on a still, leaning surface: its high end at the top edge, up to brimPx.
const restingBrim = (water: Water, width: number) => brimFor((Math.abs(water.lean) * width) / 2);

function calm(water: Water, width: number) {
  water.h.fill(0);
  water.v.fill(0);
  water.tilt = water.lean;
  water.tiltSpeed = water.brimSpeed = 0;
  water.brim = restingBrim(water, width);
}

// One frame of seconds, in short steps so the stiff springs stay steady. width: the card's, px. Once it moves less than
// WATER.still it comes to rest as calm water.
export function stepWater(water: Water, seconds: number, width: number): void {
  const frame = Math.min(seconds, WATER.maxFrameSeconds);
  const steps = Math.ceil(frame / WATER.stepSeconds);
  const dt = frame / steps;
  const { h, v } = water;
  const last = h.length - 1;
  for (let step = 0; step < steps; step++) {
    water.tiltSpeed += (-SLOSH_OMEGA * SLOSH_OMEGA * (water.tilt - water.lean) - 2 * WATER.sloshDamping * SLOSH_OMEGA * water.tiltSpeed) * dt;
    water.tilt += water.tiltSpeed * dt;
    for (let i = 0; i <= last; i++) {
      const left = h[i > 0 ? i - 1 : i];
      const right = h[i < last ? i + 1 : i];
      v[i] += (-WATER.stiffness * h[i] - WATER.damping * v[i] + WATER.spread * (left + right - 2 * h[i])) * dt;
    }
    for (let i = 0; i <= last; i++) h[i] += v[i] * dt;
  }
  const { off, moving, speed } = reach(water, width);
  const want = brimFor(off);
  water.brimSpeed += (WATER.brimSpring.stiffness * (want - water.brim) - WATER.brimSpring.damping * water.brimSpeed) * frame;
  water.brim = Math.max(0, water.brim + water.brimSpeed * frame);
  if (water.brim === 0) water.brimSpeed = Math.max(0, water.brimSpeed);
  const brimOff = Math.abs(water.brim - restingBrim(water, width));
  if (moving < WATER.still.px && speed < WATER.still.pxPerSecond && brimOff < WATER.still.px && Math.abs(water.brimSpeed) < WATER.still.pxPerSecond) calm(water, width);
}

export const isStill = (water: Water, width: number): boolean => {
  const { moving, speed } = reach(water, width);
  return moving === 0 && speed === 0 && water.brim === restingBrim(water, width) && water.brimSpeed === 0;
};

// The colour's clip: the surface across the card, drawn level down (0 full, 1 drained), and the card's bottom under it.
// Drained, the surface sits WATER.sinkPx below the bottom so its crests leave with it.
export function surface(water: Water, drawn: number, width: number, height: number): string {
  const last = water.h.length - 1;
  const mean = water.brim + drawn * (height - water.brim + WATER.sinkPx);
  const below = 2 * height + WATER.sinkPx + WATER.brimPx;
  const points: string[] = [];
  for (let i = 0; i <= last; i++) {
    const x = (width * i) / last;
    points.push(`${round(x)}px ${round(mean + water.tilt * (x - width / 2) + water.h[i])}px`);
  }
  return `polygon(${points.join(", ")}, ${width}px ${below}px, 0px ${below}px)`;
}

// + 0: never "-0px".
const round = (px: number) => Math.round(px * 10) / 10 + 0;
