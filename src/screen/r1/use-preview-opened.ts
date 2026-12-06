import { useState } from "react";
import type { NextAction } from "../../monitor/types";
import { isPreviewOpened, markOpened, openedKeyOf } from "../preview-opened";

// Whether "PR해"'s preview counts as opened (#200039666): opened anywhere, or from the R1's own bar just now — kept
// above the bar so the big tile's head says "✓ Preview" at once too (#200039698).
export function usePreviewOpened(action: NextAction | undefined) {
  const [openedHere, setOpenedHere] = useState<string | null>(null);
  const key = action ? openedKeyOf(action) : null;
  const opened = action !== undefined && (isPreviewOpened(action) || (key !== null && openedHere === key));
  const open = () => {
    if (key === null) return;
    markOpened(key);
    setOpenedHere(key);
  };
  return { opened, open };
}
