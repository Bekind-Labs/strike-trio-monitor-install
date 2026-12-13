// When each stage of a track card begins (#200039665, #200039673, #200039764): the big number counts from the moment a
// stage begins — the ready, the panel's "PR해", the PR, feedback — never from when the runner noticed it. No time ("–")
// when the start cannot be known, never a wrong one. Pure rules; the stage book (tracks.ts) gathers the answers.
import type { CiState } from "./github-ci.ts";
import type { CardStage } from "./tracks.ts";
import { CI_FAILED, CI_PASSED, CI_RUNNING, STAGE_ASSIGNED, STAGE_DEVELOPING, STAGE_PR_OPEN, STAGE_START_FAILED, STAGE_STARTING, STAGE_UNKNOWN } from "../src/monitor/wire.ts";

const withSince = (stage: string, since: number | null): CardStage => (since === null ? { stage } : { stage, since });

const CI_STAGES = { running: CI_RUNNING, passed: CI_PASSED, failed: CI_FAILED } as const;
// The PR stage counts from when it began (#200039764), and a running CI goes on counting from there, without jumping
// back; a CI that ended counts from its end. prStart null: GitHub gave no created time, so CI's own start, or no time.
export function ciCard(ci: CiState | null, prStart: number | null): CardStage {
  if (ci === null || ci.state === "unreadable") return withSince(STAGE_PR_OPEN, prStart);
  return { stage: CI_STAGES[ci.state], since: ci.state === "running" ? (prStart ?? ci.since) : ci.since };
}
// When the PR stage began: when the panel sent "PR해" for this push, else when the PR opened, or the Dev's newer push to
// it (review changes). The send comes first, so the count never jumps back when the PR opens.
export function prStartOf(sentAt: number | null, openedAt: number | undefined, pushedAt: number | null | undefined): number | null {
  if (sentAt !== null) return sentAt;
  if (openedAt === undefined) return null;
  return typeof pushedAt === "number" ? Math.max(openedAt, pushedAt) : openedAt;
}
// "PR해" counts for the Dev's latest push only: one sent before it was for an earlier push (#200039764).
export const sentForPush = (sentAt: number | null, pushedAt: number | null | undefined) => (sentAt !== null && (typeof pushedAt !== "number" || sentAt >= pushedAt) ? sentAt : null);

// Feedback newer than the Dev's last push means the Dev is changing it again (#200039665): the card says
// "Developing" over the push's preview and CI stages, since the first such feedback, until the Dev pushes again.
// null — follow the push as before — without the push's time or any feedback after it.
export function feedbackAfter(pushedAt: number | null | undefined, ...feedback: (number | null)[]): number | null {
  if (typeof pushedAt !== "number") return null;
  const after = feedback.filter((at): at is number => at !== null && at > pushedAt);
  return after.length === 0 ? null : Math.min(...after);
}
// A Developing card counts from the Dev's ready (#200039665); with no ready time it shows no time, never a wrong one.
export const developingCard = (since: number | null): CardStage => withSince(STAGE_DEVELOPING, since);
// A Dev usually comes up within a minute of its ready (45–50 s seen, #200039673); npm ci can add a minute or two. A
// ready that has not turned into Developing by then — refused by its guard, its terminal never opened, its session
// never began — says so instead of Starting forever. Developing still follows if the Dev begins after all.
export const START_FAILED_AFTER_MS = 3 * 60_000;
// Tracker Boot says not started: Starting from a ready for this story (#200039673), else Assigned with no time.
export const assignedCard = (readyAt: number | null, now: number): CardStage => {
  if (readyAt === null) return { stage: STAGE_ASSIGNED };
  return { stage: now - readyAt >= START_FAILED_AFTER_MS ? STAGE_START_FAILED : STAGE_STARTING, since: readyAt };
};
// Tracker Boot or git has not answered yet about a story just readied (#200039764): Starting from the ready at once. Not
// past START_FAILED_AFTER_MS — a source that never answers cannot say the start failed — and not without a ready.
export const startingBeforeAnswers = (readyAt: number | null, now: number): CardStage =>
  readyAt !== null && now - readyAt < START_FAILED_AFTER_MS ? { stage: STAGE_STARTING, since: readyAt } : { stage: STAGE_UNKNOWN };
