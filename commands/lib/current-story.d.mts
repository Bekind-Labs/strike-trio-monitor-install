// Types for current-story.mjs — the PM session's helpers run it with plain Node, the runner imports it.
export type CurrentStory = { number: number; title: string };
export function parseCurrentStory(text: string): CurrentStory | null;
export function currentStory(repo: string, dev: string): CurrentStory | null;
