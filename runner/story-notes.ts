// What the runner keeps per story until it is long accepted (#200039690 Mac-side stories, #200039691 story pages):
// "PR해" is replaced long before the merge, and the runner starts again when it follows a merge, so it lives in a
// JSON file in the config dir. Written only when a note changes, not on every poll.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Story = { product: string; dev: string; story: number };
export type Noted<T> = Story & T;

// A Dev has one story at a time: a few dozen is far more than are ever waiting for Accept.
const KEEP = 50;

const isStory = (s: Partial<Story> | null): s is Story => typeof s?.product === "string" && typeof s.dev === "string" && typeof s.story === "number";

function load<T>(file: string, read: (saved: Record<string, unknown>) => T | null): Noted<T>[] {
  try {
    const saved: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(saved)) return [];
    return saved.flatMap((s) => {
      const value = isStory(s) ? read(s) : null;
      return value === null ? [] : [{ product: s.product, dev: s.dev, story: s.story, ...value }];
    });
  } catch {
    return []; // None noted yet.
  }
}

// read: a saved note's own fields, or null to drop it; same: whether two notes say the same.
export function openStoryNotes<T extends object>(dir: string, name: string, read: (saved: Record<string, unknown>) => T | null, same: (a: T, b: T) => boolean) {
  const file = join(dir, name);
  let noted = load(file, read);
  const find = (product: string, dev: string, story: number) => noted.find((s) => s.product === product && s.dev === dev && s.story === story);
  return {
    find,
    // null forgets the story's note.
    put(product: string, dev: string, story: number, value: T | null) {
      const known = find(product, dev, story);
      if (known === undefined ? value === null : value !== null && same(known, value)) return;
      const others = noted.filter((s) => s !== known);
      noted = (value === null ? others : [...others, { product, dev, story, ...value }]).slice(-KEEP);
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(file, JSON.stringify(noted));
    },
  };
}
