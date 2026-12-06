import { useEffect, useRef, type ReactNode } from "react";
import type { BackStays } from "./back-stays";
import type { FullScreen } from "./full-screen";

// The panel opens and reloads straight onto the cards (#200039664): no start screen and no sound. What a
// browser allows only from a tap is armed by any tap on the panel instead: back stays on the panel
// (#200039642) — every tap keeps a history entry for back to take — and, in a Chrome tab, full screen
// (#200039313). The installed app is full screen already. A tap brings back the full screen that the
// first back press left.
export function PanelTaps({ back, fullScreen, children }: { back: BackStays; fullScreen: FullScreen; children: ReactNode }) {
  // Full screen asked for once, from the first tap. After that, only a full screen this page entered
  // itself comes back on a tap; where the browser refused it, a tap does not ask again (it would only
  // warn on every tap).
  const askedFullScreen = useRef(false);
  const wentFullScreen = useRef(false);

  useEffect(() => {
    function goFullScreen() {
      fullScreen
        .enter()
        .then(() => { wentFullScreen.current = true; })
        .catch((error: unknown) => console.warn("Could not go full screen:", error));
    }
    // Capture: a tap counts even where the panel stops it from going further (the R1's bottom bar).
    const onTap = () => {
      back.arm();
      if (fullScreen.isOn()) return;
      if (!askedFullScreen.current || wentFullScreen.current) goFullScreen();
      askedFullScreen.current = true;
    };
    document.addEventListener("click", onTap, true);
    return () => document.removeEventListener("click", onTap, true);
  }, [back, fullScreen]);

  return <>{children}</>;
}
