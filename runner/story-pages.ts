// The page each story's "PR해" opened its preview on (#200039691): the PM session gives it (--page "?demo=…",
// #200039563 / #200039666), so the scene that shows the story. Acceptance opens on the same page after the merge.
// Kept in <config dir>/story-pages.json until long accepted (story-notes.ts). null: the front page.
import { openStoryNotes } from "./story-notes.ts";

type StoryPage = { page: string };

const readPage = ({ page }: Record<string, unknown>): StoryPage | null => (typeof page === "string" ? { page } : null);

export type StoryPages = {
  note(product: string, dev: string, story: number, page: string | null): void;
  pageOf(product: string, dev: string, story: number): string | null;
};

export function openStoryPages(dir: string): StoryPages {
  const notes = openStoryNotes(dir, "story-pages.json", readPage, (a, b) => a.page === b.page);
  return {
    note: (product, dev, story, page) => notes.put(product, dev, story, page === null ? null : { page }),
    pageOf: (product, dev, story) => notes.find(product, dev, story)?.page ?? null,
  };
}
