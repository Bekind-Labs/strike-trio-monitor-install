import { useState } from "react";

// How many times a value has changed since this part first showed (#200039572): 0 while it is as it was, so what was
// there when the panel opened does not move. Keyed by it, an element is new on each change and its change plays again.
// Kept as state from the last render, as React has it for values that follow props.
export function useChangeTurn(value: string | undefined): number {
  const [seen, setSeen] = useState({ value, turn: 0 });
  if (seen.value !== value) {
    const next = { value, turn: seen.turn + 1 };
    setSeen(next);
    return next.turn;
  }
  return seen.turn;
}
