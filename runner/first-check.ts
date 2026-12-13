// The first-time check (#200039758): step 3 of the first-time setup. Once the panel has used the key (onboarding.ts
// paired), the runner sends one check sentence to every registered Dev by itself — one Dev at a time, through the
// panel's own path (dev-sentences.ts checkOnce) — and records onboarding done once every Dev was reached or held.
// After that it never runs again. The setup page shows the check (status) until every Dev is reached; with a test held
// it stays until the PM opens the everyday page, which then shows the HELD line until the test goes in.
import type { Project } from "./config.ts";
import type { LastSentence, SetupHeld } from "./dev-sentences.ts";
import type { Onboarding } from "./onboarding.ts";

// A Dev's row on the check step: SENDING until its check is done; then HELD for what is held for it (the test, or a
// real sentence the check gave way to), or REACHED with how long ago.
export type SetupCheckDev = { product: string; dev: string; state: "sending" | "reached" | "held"; ago?: number; say?: string; test?: true };
// finished: every Dev was checked. sendingTo: the Dev the check is typing into now.
export type SetupCheck = { finished: boolean; sendingTo: string | null; devs: SetupCheckDev[] };

type Options = { onboarding: Onboarding; projects: () => Project[]; checkOnce: (project: Project, dev: string) => Promise<"reached" | "held">; heldForSetup: () => SetupHeld[]; lastSentences: () => LastSentence[]; now: () => number };

type Whose = { product: string; dev: string };
const keyOf = ({ product, dev }: Whose) => `${product}\u0000${dev}`;
const devsOf = (projects: Project[]) => projects.flatMap((project) => project.devs.map((dev) => ({ project, product: project.product, dev })));

export function createFirstCheck({ onboarding, projects, checkOnce, heldForSetup, lastSentences, now }: Options) {
  const checked = new Set<string>();
  let sending: Whose | null = null;
  // Finished by this runner: the page stays on the result while a test is held, until the PM moves on.
  let finishedHere = false;
  let movedOn = false;

  async function tick(): Promise<void> {
    if (!onboarding.paired() || onboarding.done() || sending) return;
    const devs = devsOf(projects());
    for (const whose of devs.filter((d) => !checked.has(keyOf(d)))) {
      sending = whose;
      try {
        await checkOnce(whose.project, whose.dev);
      } finally {
        sending = null;
      }
      checked.add(keyOf(whose));
    }
    if (devs.length > 0 && devs.every((d) => checked.has(keyOf(d)))) {
      onboarding.markDone();
      finishedHere = true;
    }
  }

  function rowOf(whose: Whose): SetupCheckDev {
    const { product, dev } = whose;
    if (!checked.has(keyOf(whose))) return { product, dev, state: "sending" };
    const held = heldForSetup().find((h) => h.product === product && h.dev === dev);
    if (held) return { product, dev, state: "held", say: held.say, ...(held.check ? { test: true as const } : {}) };
    const last = lastSentences().find((l) => l.product === product && l.dev === dev && l.result === "reached");
    return { product, dev, state: "reached", ago: last ? now() - last.at : 0 };
  }

  function status(): SetupCheck | null {
    if (!onboarding.paired()) return null;
    if (onboarding.done() && (!finishedHere || movedOn)) return null;
    const devs = devsOf(projects()).map(rowOf);
    if (finishedHere && devs.every(({ state }) => state === "reached")) return null;
    return { finished: finishedHere, sendingTo: sending?.dev ?? null, devs };
  }

  return {
    tick,
    status,
    // OPEN THE EVERYDAY PAGE on the check's result.
    openEveryday: () => void (movedOn = true),
  };
}
