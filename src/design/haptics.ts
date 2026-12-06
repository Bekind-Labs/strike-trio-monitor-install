// Haptic strengths live here only, as named tokens, like motion timing (#200039653): components ask for a strength
// by name through buzz(), never with a length. Tune them on the Flip, here.
// tick: a tap landed or a page snapped. click: a hold began. heavy: something now runs on the Mac.
export const HAPTIC_MS = { tick: 30, click: 45, heavy: 120 } as const;
export type Haptic = keyof typeof HAPTIC_MS;

type Device = Partial<Pick<Navigator, "vibrate">>;

// One short buzz through the Vibration API, which Chrome on Android allows once the page has been touched. Where
// there is no vibration nothing happens, and the Flip's own vibration setting silences it. Prefers-reduced-motion
// does not. Only the Flip's screen calls it: the R1's vibrator does not buzz even from adb (Heewon 2026-12-05).
export function buzz(kind: Haptic, device: Device | undefined = globalThis.navigator): void {
  device?.vibrate?.(HAPTIC_MS[kind]);
}
