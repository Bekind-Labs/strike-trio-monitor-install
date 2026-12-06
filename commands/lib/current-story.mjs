// A Dev's current story, from the track file the PM session writes under `## 현재 스토리` or `## Current Story` as
// `### #<id> — <title>`. Node built-ins only: stage-watch.mjs and asked-stop.mjs read it, and Strike Trio copies
// them together.
import { readFileSync } from "node:fs";
import { join } from "node:path";

// KR track files say "현재 스토리", EN track files say "Current Story" (1.9.0 — EN projects heard nothing before).
const SECTION = /^## (?:현재 스토리|Current Story)[ \t]*$/m;
const NEXT_SECTION = /^## /m;
const COMMENT = /<!--[\s\S]*?-->/g;
const STORY_HEADER = /^### #(\d+)[ \t]+[—–-][ \t]+(.+?)[ \t]*$/m;

export function parseCurrentStory(text) {
  const start = SECTION.exec(text);
  if (!start) return null;
  const rest = text.slice(start.index + start[0].length);
  const end = NEXT_SECTION.exec(rest);
  // The section's template header sits in an HTML comment — it is an example, not a story.
  const section = (end ? rest.slice(0, end.index) : rest).replace(COMMENT, "");
  const header = STORY_HEADER.exec(section);
  return header ? { number: Number(header[1]), title: header[2] } : null;
}

export function currentStory(repo, dev) {
  try {
    return parseCurrentStory(readFileSync(join(repo, "documents", "tracks", `dev-${dev}.md`), "utf8"));
  } catch {
    return null; // No track file for this Dev yet: nothing to hear.
  }
}
