// The acceptance I opened through the runner (#200039654): /open-acceptance/<product>/<dev>/<commit> sends the
// browser to the project's acceptance and remembers which Dev's merge it was opened for — on the phone or in the
// Mac's browser, which reach the same runner. Nothing reads it yet; Accept from the panel (#200039656) will offer
// ACCEPT only after acceptance was opened. The address comes only from the runner's config, never from the link.
import type { Project } from "./config.ts";
import { createOpenedLinks, isCommitId } from "./opened-links.ts";
import { previewPage } from "./preview-opens.ts";
import { repoFromReleaseUrl } from "../commands/lib/acceptance-run.mjs";

export function createAcceptanceOpens({ projects }: { projects: () => Project[] }) {
  const opened = createOpenedLinks();
  return {
    // The acceptance to send the browser to, or null when the runner knows none for this product or Dev — then nothing is recorded.
    // page: the scene the story's "PR해" opened its preview on (#200039691); one that would leave acceptance opens acceptance itself.
    // An APK project's acceptance is its GitHub release page (#200040239): it has no scenes, so it opens as it is.
    open(product: string, dev: string, commit: string, page?: string): string | null {
      const project = projects().find((each) => each.product === product);
      // A Dev the config does not hold gets nothing, so token-free links cannot push real openings out (#200039699).
      const url = project?.devs.includes(dev) ? project.acceptance : undefined;
      if (!url || !isCommitId(commit)) return null;
      opened.record(product, dev, commit);
      return (page && !repoFromReleaseUrl(url) && previewPage(url, page)) || url;
    },
    isOpened: opened.has,
  };
}
