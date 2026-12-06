// Reads a Dev's current story from its track file (#200039284). The PM session writes it under
// `## 현재 스토리` as `### #<id> — <title>`; that header is the only thing the runner relies on. The parser
// lives in commands/lib/stage-watch.mjs (#200039545), which the PM session's listener runs without the runner.
export { parseCurrentStory, type CurrentStory } from "../commands/lib/stage-watch.mjs";
