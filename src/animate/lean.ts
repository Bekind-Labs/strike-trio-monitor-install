import { WATER_TILT } from "../design/motion";
import { joltWater, leanWater, type Water } from "./water";

// The R1 in the hand (#200039984): a devicemotion reading, as the panel's WebView gives it, becomes where the water's
// surface leans and how hard a sideways jolt swings it. W3C axes: x to the screen's right, y to its top;
// accelerationIncludingGravity points away from the ground, acceleration is the push alone (both m/s²); interval, ms.
type Axes = { x: number | null; y: number | null; z: number | null };
export type MotionReading = { accelerationIncludingGravity: Axes | null; acceleration: Axes | null; interval: number };

const DEG = Math.PI / 180;

// The R1's roll, degrees, right side down positive — the same held upright or lifted flat. Gravity alone: the push is
// taken out, so a sideways jolt does not read as a tilt. null when the reading carries no gravity.
function rollOf({ accelerationIncludingGravity: all, acceleration: push }: MotionReading): number | null {
  if (!all || all.x === null || all.y === null || all.z === null) return null;
  const x = all.x - (push?.x ?? 0);
  const y = all.y - (push?.y ?? 0);
  const z = all.z - (push?.z ?? 0);
  const g = Math.hypot(x, y, z);
  return g === 0 ? null : Math.asin(Math.max(-1, Math.min(1, -x / g))) / DEG;
}

// The surface's slope across the card, px down per px right, that keeps it level with the world: the R1 rolled right,
// its right side down, the world's level runs up to the screen's right. Inside the dead zone it is the desk: level.
export function leanOf(reading: MotionReading): number {
  const roll = rollOf(reading);
  if (roll === null || Math.abs(roll) < WATER_TILT.deadZoneDeg) return 0;
  const clamped = Math.max(-WATER_TILT.clampDeg, Math.min(WATER_TILT.clampDeg, roll));
  return -Math.tan(clamped * DEG) + 0;
}

// How much a sideways push swings the surface, as a change in its slope's speed: pushed right, the water stays behind
// and piles up on the left — its slope runs down to the right. Nothing inside the dead zone.
export function joltOf({ acceleration, interval }: MotionReading): number {
  const x = acceleration?.x ?? 0;
  if (Math.abs(x) < WATER_TILT.joltDeadZone) return 0;
  return WATER_TILT.jolt * x * (interval / 1000);
}

// One reading felt by the water: it leans to the R1's roll and swings on a jolt. A still hand trembles less than
// holdDeg and leaves the lean where it is; set back on the desk it is level at once, as the dead zone is wider than
// holdDeg. true when it changed the water — only then must it be drawn, so a still desk or a still hand draws no frames.
export function feel(water: Water, reading: MotionReading): boolean {
  let changed = false;
  const lean = leanOf(reading);
  const turned = Math.abs(Math.atan(lean) - Math.atan(water.lean)) / DEG;
  if (lean !== water.lean && turned >= WATER_TILT.holdDeg) {
    leanWater(water, lean);
    changed = true;
  }
  const jolt = joltOf(reading);
  if (jolt !== 0) {
    joltWater(water, jolt);
    changed = true;
  }
  return changed;
}
