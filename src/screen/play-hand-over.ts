import { act } from "@testing-library/react";
import { finishMotion } from "../animate/finish-motion";

// For tests (#200039571): after a swipe or a dot, the bottom half hands over in two sides — the old parts leave, then
// the new ones arrive. This plays both to their end, so the bottom half is about the product shown on top.
export function playHandOver(): void {
  act(() => finishMotion());
  act(() => finishMotion());
}
