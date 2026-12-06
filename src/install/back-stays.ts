// Back stays on the panel — on the R1 only (#200039642, narrowed by #200039646). On the R1, back closes Jelly and leaves the device on an empty
// screen. The page keeps one extra history entry on top of itself, so back takes that entry instead of
// leaving. Chrome skips entries added without a tap when going back, so the entry is added from a tap
// (arm), and once more when back takes it (popstate) for browsers that allow it.
// The entry is pushed at the page's current address: main.tsx wipes the #pair= token with replaceState
// before any tap, so the token never lands in an entry back can return to.
// The Flip is a real phone with an app icon: there back leaves the panel as it leaves any page, so no entry
// is added. Which device it is gets asked at each tap and each back, the way the layout tells them apart.
export type BackStays = { arm(): void };

type PageHistory = Pick<History, "state" | "pushState">;

const MARK = "strike-trio-monitor.back-stays";

export function keepBackOnPanel(
  history: PageHistory,
  events: Pick<EventTarget, "addEventListener">,
  holdsBack: () => boolean,
): BackStays {
  const armed = () => (history.state as Record<string, unknown> | null)?.[MARK] === true;
  const arm = () => {
    if (holdsBack() && !armed()) history.pushState({ [MARK]: true }, "");
  };
  events.addEventListener("popstate", arm);
  return { arm };
}
