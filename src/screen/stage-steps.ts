// The seven steps of a story's cycle on its card (#200039542). The bar shows only stages the runner already reads
// — no time estimate, no percent — and how far the story got, not whether it is healthy (a failed CI stays on CI;
// the chip tells the result).
import {
  ACCEPTANCE_DEPLOY,
  ACCEPTANCE_NOT_CONFIRMED,
  ACCEPTANCE_READY,
  CI_FAILED,
  CI_PASSED,
  CI_RUNNING,
  PREVIEW_DEPLOY,
  PREVIEW_NOT_CONFIRMED,
  PREVIEW_READY,
  STAGE_ASSIGNED,
  STAGE_DEVELOPING,
  STAGE_MERGED,
  STAGE_PR_OPEN,
  STAGE_PUSHED,
  STAGE_READY_STOPPED,
  STAGE_START_FAILED,
  STAGE_STARTING,
} from "../monitor/wire";

export const STEPS = ["Assigned", "Developing", "Pushed", "PR", "CI", "Merged", "Acceptance"] as const;

// Each step and the stage names that put a story on it. Tracker Boot's own names (Finished, Delivered, Accepted,
// Rejected) show when git has no trace of the story; Rejected goes back to developing. Starting is the beginning of
// developing (#200039673); a start that failed, or a ready that stopped (#200039707), never left Assigned.
const STAGES_OF_STEP: readonly (readonly string[])[] = [
  [STAGE_ASSIGNED, STAGE_START_FAILED, STAGE_READY_STOPPED],
  [STAGE_STARTING, STAGE_DEVELOPING, "Rejected"],
  [STAGE_PUSHED, PREVIEW_DEPLOY, PREVIEW_READY, PREVIEW_NOT_CONFIRMED, "Finished"],
  [STAGE_PR_OPEN],
  [CI_RUNNING, CI_PASSED, CI_FAILED],
  [STAGE_MERGED, ACCEPTANCE_DEPLOY, ACCEPTANCE_NOT_CONFIRMED, "Delivered"],
  [ACCEPTANCE_READY, "Accepted"],
];

// How many steps the stage fills, or null for a stage the bar cannot place ("Status unknown", anything new):
// then the card shows no bar rather than claim progress it cannot read.
// A start that never began (#200039673), or a ready that stopped before it (#200039707), is "needs you": every place
// that shows the stage marks it in Peach 700.
export const isStartTrouble = (stage: string) => stage === STAGE_START_FAILED || stage === STAGE_READY_STOPPED;

export function stepsFilled(stage: string): number | null {
  const step = STAGES_OF_STEP.findIndex((stages) => stages.includes(stage));
  return step === -1 ? null : step + 1;
}

// The road ahead (#200039695): when nothing waits on me, the bottom half lists the shown Dev's seven steps — done, now,
// ahead — and marks the three where I act: the preview after a push, the merge after CI, the Accept on acceptance.
export type Step = (typeof STEPS)[number];
export type RoadStep = { name: Step; state: "done" | "now" | "ahead"; you?: string };

const YOU_AT: Partial<Record<Step, string>> = { Pushed: "You · Preview", CI: "You · Merge", Acceptance: "You · Accept" };

// No road for a stage the bar cannot place: it does not guess where the story is.
export function roadOf(stage: string): RoadStep[] | null {
  const filled = stepsFilled(stage);
  if (filled === null) return null;
  return STEPS.map((name, place) => ({
    name,
    state: place + 1 < filled ? "done" : place + 1 === filled ? "now" : "ahead",
    ...(YOU_AT[name] && { you: YOU_AT[name] }),
  }));
}

// One line under the road: what comes to me next at this stage. A stage with a line of its own first, then its step's.
// A ready that stopped names why, in the runner's few words (#200039707), and sends me to the PM session.
const NEXT_AT_STAGE: Record<string, (dev: string, why?: string) => string> = {
  [STAGE_READY_STOPPED]: (_dev, why) => `ready stopped${why ? ` — ${why}` : ""} · ask the PM session`,
  [STAGE_START_FAILED]: (dev) => `Next for you: start ${dev} again — its start failed.`,
  [PREVIEW_READY]: (dev) => `Next for you: open ${dev}’s preview once the PM session has checked it.`,
  [CI_PASSED]: () => "Next for you: merge once the PM session has reviewed the PR.",
  [CI_FAILED]: (dev) => `Next for you: merge once ${dev} fixes CI.`,
  [ACCEPTANCE_READY]: () => "Next for you: open acceptance and accept.",
  Accepted: () => "Nothing more for you on this story.",
};

const NEXT_AT_STEP: readonly ((dev: string) => string)[] = [
  (dev) => `Next for you: open ${dev}’s preview once it pushes.`,
  (dev) => `Next for you: open ${dev}’s preview once it pushes.`,
  (dev) => `Next for you: open ${dev}’s preview once it deploys.`,
  () => "Next for you: merge once CI passes.",
  () => "Next for you: merge once CI passes.",
  () => "Next for you: accept once acceptance is ready.",
  () => "Next for you: open acceptance and accept.",
];

export function nextForYouText(stage: string, dev: string, readyStopped?: string): string | null {
  const filled = stepsFilled(stage);
  if (filled === null) return null;
  return (NEXT_AT_STAGE[stage] ?? NEXT_AT_STEP[filled - 1])(dev, readyStopped);
}
