// The panel's full screen on the R1 (#200039663). Jelly, the R1's browser, focuses its address bar and opens the
// keyboard over the panel whenever the page's full screen ends — every load ends it, so every version reload
// (#200039661) left the panel under a keyboard, and so does a back press. Checked on the R1 2026-12-04: reload(),
// location.replace() and exitFullscreen() all do it, so no page-side reload avoids it; going full screen again
// closes the keyboard and the address bar in one step. The R1 is a dedicated panel — nobody leaves full screen
// there on purpose (PM 2026-12-04) — so the keeper brings the panel back whenever it finds it out of full screen.

// The page in front of the browser on a device: the panel, or another page opened in its tab (a Dev's preview,
// #200039666). id: that tab and address; kept: this page's full screen came from the keeper.
export type FrontPage = { panel: true; fullScreen: boolean } | { panel: false; id: string; fullScreen: boolean; kept: boolean };

// The page in front of the browser on a device; null where there is none the runner can reach (the Flip, whose
// Chrome keeps the panel as an installed app), or where something else is in front of it.
export type PanelBrowser = {
  front(serial: string): Promise<FrontPage | null>;
  enterFullScreen(serial: string): Promise<boolean>;
  backToPanel(serial: string): Promise<boolean>;
};

export type FullScreenKeeper = { tick(serial: string): Promise<void> };

// A page other than the panel, left alone this long, gives the R1 back to the panel (#200039666).
export const AWAY_LIMIT_MS = 5 * 60_000;

// Another page in the panel's tab is kept full screen like the panel. Seen on the R1 2026-12-05: back on it first
// only ends that full screen, so a page that was kept full screen and is no longer means back was pressed — the
// keeper takes it to the panel then, and after AWAY_LIMIT_MS with nobody pressing back.
export function createFullScreenKeeper(browser: PanelBrowser, { now = Date.now }: { now?: () => number } = {}): FullScreenKeeper {
  // Per device: the other page in front, and since when.
  const away = new Map<string, { id: string; since: number }>();

  function awaySince(serial: string, id: string): number {
    const seen = away.get(serial);
    if (seen?.id === id) return seen.since;
    away.set(serial, { id, since: now() });
    return now();
  }

  return {
    async tick(serial) {
      const page = await browser.front(serial);
      if (!page) return;
      if (page.panel) {
        away.delete(serial);
        // A refusal is asked again on the next tick.
        if (!page.fullScreen) await browser.enterFullScreen(serial);
        return;
      }
      const backPressed = page.kept && !page.fullScreen;
      if (backPressed || now() - awaySince(serial, page.id) >= AWAY_LIMIT_MS) await browser.backToPanel(serial);
      else if (!page.fullScreen) await browser.enterFullScreen(serial);
    },
  };
}
