// The previews I opened through the runner (#200039579): a link such as /open/<product>/<dev>/<commit> sends the
// browser to that Dev's preview and remembers that this push's preview was opened. The Mac's browser and the
// phone reach the same runner, so opening it on either unlocks "PR해" on the phone (and the R1).
// The address comes only from the runner's config, never from the link. Kept in memory: after a restart the
// phone's own storage still remembers what was opened there.
import type { NextAction } from "../src/monitor/types.ts";
import type { Project } from "./config.ts";
import { createOpenedLinks, isCommitId } from "./opened-links.ts";

// A page on a Dev's preview (a path, query or hash) as the address to open, or null when it would leave the preview.
export function previewPage(base: string, page: string): string | null {
  try {
    const url = new URL(page, base.replace(/\/*$/, "/")).href;
    return new URL(url).origin === new URL(base).origin ? url : null;
  } catch {
    return null;
  }
}

export function createPreviewOpens({ projects }: { projects: () => Project[] }) {
  const opened = createOpenedLinks();

  const isOpened = (product: string, dev: string, sha: string | null) => sha !== null && opened.has(product, dev, sha);

  return {
    // The preview to send the browser to, or null when the runner knows none for this Dev — then nothing is recorded.
    // page: where on it (#200039666); a page that would leave the preview opens the preview itself.
    open(product: string, dev: string, commit: string, page?: string): string | null {
      const url = projects().find((project) => project.product === product)?.previews?.[dev];
      if (!url || !isCommitId(commit)) return null;
      opened.record(product, dev, commit);
      return (page && previewPage(url, page)) || url;
    },
    // Marks the PR action (the PR button, or "PR해" before 2.2.0) of a push whose preview was opened here.
    stamp(actions: NextAction[]): NextAction[] {
      return actions.map((action) =>
        action.preview && isOpened(action.product, action.dev, action.preview.sha)
          ? { ...action, preview: { ...action.preview, opened: true as const } }
          : action,
      );
    },
  };
}
