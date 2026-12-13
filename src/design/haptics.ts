import { layoutOf } from "../screen/screen-layout";

// Haptic strengths live here only, as named tokens, like motion timing (#200039653): components ask for a strength
// by name through buzz(), never with a length. Each device has its own lengths, tuned on it, here.
// tick: a tap landed, a page snapped or the wheel turned a notch. click: a hold began. heavy: something now runs on
// the Mac.
// The Flip's.
export const HAPTIC_MS = { tick: 30, click: 45, heavy: 120 } as const;
export type Haptic = keyof typeof HAPTIC_MS;
// The R1's, in its own app (#200039836). Its motor has no strength control, so length is the only knob, and 30 ms is
// not felt there (spike #200039647: 45, 60, 80 and 120 are). Chosen on the R1 with Heewon (2026-12-07): tick 60,
// heavy 120 (80/160 felt too strong in real use). The R1 has no hold, so click only keeps the order.
export const R1_HAPTIC_MS: Record<Haptic, number> = { tick: 60, click: 90, heavy: 120 };

type Device = Partial<Pick<Navigator, "vibrate" | "userAgent">>;
type Screen = Pick<Window, "innerWidth" | "innerHeight">;

// The R1's panel app is a WebView, which says "; wv" in its user agent. Jelly strips it, and Jelly has no permission
// to vibrate — the R1 there does not buzz even from adb (Heewon 2026-12-05) — so on Jelly nothing tries.
const IN_R1_APP = /; wv\)/;

function lengthsOn(device: Device, screen: Screen | undefined): Record<Haptic, number> | undefined {
  if (!screen || layoutOf(screen.innerWidth, screen.innerHeight) !== "r1") return HAPTIC_MS;
  return IN_R1_APP.test(device.userAgent ?? "") ? R1_HAPTIC_MS : undefined;
}

// Turning the R1's wheel fast sends notches faster than a buzz lasts, and each new buzz restarts the motor, so they
// would run together into one long buzz that trails after the wheel stops. On the R1 a short buzz that would start
// before the last one ended is skipped; the heavy buzz always goes. Kept per vibrate function (the device's, or a
// test's own), and a clock that went back does not count as still buzzing.
type Vibrate = NonNullable<Device["vibrate"]>;
const lastBuzz = new WeakMap<Vibrate, { from: number; to: number }>();
const stillBuzzing = (vibrate: Vibrate, now: number) => {
  const last = lastBuzz.get(vibrate);
  return last !== undefined && last.from <= now && now < last.to;
};

// One short buzz through the Vibration API, which Chrome on Android allows once the page has been touched. Where
// there is no vibration nothing happens, and the device's own vibration setting silences it. Prefers-reduced-motion
// does not.
export function buzz(kind: Haptic, device: Device | undefined = globalThis.navigator, screen: Screen | undefined = globalThis.window, now = performance.now()): void {
  if (!device?.vibrate) return;
  const vibrate = device.vibrate;
  const lengths = lengthsOn(device, screen);
  if (!lengths) return;
  if (lengths === R1_HAPTIC_MS) {
    if (kind !== "heavy" && stillBuzzing(vibrate, now)) return;
    lastBuzz.set(vibrate, { from: now, to: now + lengths[kind] });
  }
  device.vibrate(lengths[kind]);
}
