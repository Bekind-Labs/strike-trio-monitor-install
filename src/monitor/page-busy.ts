// Whether the PM is in the middle of something on the panel (#200039661), so a version reload waits: a finger is
// down (holding a button, draining a card) or a confirm dialog is open. Both layouts ask with role="alertdialog"
// (ConfirmRun, ConfirmDecline, the R1's AskTile), so one look at the page covers the Flip and the R1.
type Page = Pick<Window, "addEventListener" | "removeEventListener">;

export type PageBusy = { isBusy(): boolean; stop(): void };

export function pageBusy(page: Page, doc: Pick<Document, "querySelector">): PageBusy {
  const down = new Set<number>();
  const onDown = (event: Event) => void down.add((event as PointerEvent).pointerId);
  const onUp = (event: Event) => void down.delete((event as PointerEvent).pointerId);
  // Capture: a finger counts even where the panel stops the event from going further (the R1's bottom bar).
  page.addEventListener("pointerdown", onDown, true);
  page.addEventListener("pointerup", onUp, true);
  page.addEventListener("pointercancel", onUp, true);
  return {
    isBusy: () => down.size > 0 || doc.querySelector('[role="alertdialog"]') !== null,
    stop() {
      page.removeEventListener("pointerdown", onDown, true);
      page.removeEventListener("pointerup", onUp, true);
      page.removeEventListener("pointercancel", onUp, true);
      down.clear();
    },
  };
}
