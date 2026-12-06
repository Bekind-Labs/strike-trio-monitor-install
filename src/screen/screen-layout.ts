import { useEffect, useState } from "react";

// Which layout the panel takes (#200039622): the phone's two halves, or the R1's one big tile. Picked by the
// screen's size and shape, never by the user agent — a small 3:4-ish portrait screen is an R1.
export type ScreenLayout = "phone" | "r1";

// The R1 in full screen is about 404×539 (0.75); without full screen the browser's bars make it a little squarer.
// The Flip5 (about 0.45) is far narrower, its cover screen and anything landscape far squarer, a tablet wider.
const R1_MAX_WIDTH = 480;
const R1_MIN_RATIO = 0.65;
const R1_MAX_RATIO = 0.9;

export function layoutOf(width: number, height: number): ScreenLayout {
  const ratio = width / height;
  return width <= R1_MAX_WIDTH && ratio >= R1_MIN_RATIO && ratio <= R1_MAX_RATIO ? "r1" : "phone";
}

type Page = Pick<Window, "innerWidth" | "innerHeight" | "addEventListener" | "removeEventListener">;

// The layout for the window now, followed as it resizes (full screen on, a rotation).
export function useScreenLayout(page: Page): ScreenLayout {
  const read = () => layoutOf(page.innerWidth, page.innerHeight);
  const [layout, setLayout] = useState(read);
  useEffect(() => {
    const onResize = () => setLayout(layoutOf(page.innerWidth, page.innerHeight));
    page.addEventListener("resize", onResize);
    return () => page.removeEventListener("resize", onResize);
  }, [page]);
  return layout;
}
