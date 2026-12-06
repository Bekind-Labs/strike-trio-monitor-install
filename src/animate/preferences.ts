// Every motion respects the device's reduced-motion setting (#200039657, as in Panorama's src/lib/animate).
export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
