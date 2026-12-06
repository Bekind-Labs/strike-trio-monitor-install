import { useState } from "react";

// One of several pending items is shown at a time (#200039294). The PM picks by tapping through them in
// order; the one picked stays shown while others come and go, and once it is gone the first left comes up.
// pinned: an item the PM picked by tapping its Dev's card (#200039448) — shown while it is there, and the
// tapping through goes on from it.
export function useCycle<T>(items: T[], keyOf: (item: T) => string, pinned?: string) {
  const [chosen, setChosen] = useState<string | null>(null);
  const index = Math.max(0, items.findIndex((item) => keyOf(item) === (pinned ?? chosen)));
  return {
    shown: items[index] as T | undefined,
    others: Math.max(0, items.length - 1),
    showNext: () => setChosen(keyOf(items[(index + 1) % items.length])),
  };
}
