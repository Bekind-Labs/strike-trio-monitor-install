// Mac-side stories (#200039690): the stories whose "PR해" had nothing to see on screen — the PM session marked it
// "preview": "none" (#200039652). They are checked by using them on the real Mac, so the panel offers ACCEPT without
// sending me to acceptance first, with what to check on the Mac when the PM session gave it (--check). Kept in
// <config dir>/mac-side.json until long accepted (story-notes.ts).
import { openStoryNotes } from "./story-notes.ts";

type MacSide = { check: string | null };

// A file from before --check has no check: none was given.
const readMacSide = ({ check = null }: Record<string, unknown>): MacSide | null => (check === null || typeof check === "string" ? { check } : null);

export type MacSideStories = {
  note(product: string, dev: string, story: number, check: string | null): void;
  has(product: string, dev: string, story: number): boolean;
  checkOf(product: string, dev: string, story: number): string | null;
};

export function openMacSideStories(dir: string): MacSideStories {
  const notes = openStoryNotes(dir, "mac-side.json", readMacSide, (a, b) => a.check === b.check);
  return {
    note: (product, dev, story, check) => notes.put(product, dev, story, { check }),
    has: (product, dev, story) => notes.find(product, dev, story) !== undefined,
    checkOf: (product, dev, story) => notes.find(product, dev, story)?.check ?? null,
  };
}
