import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createDemoSource } from "./monitor/demo-source";
import { followRunner } from "./monitor/follow-runner";
import { pageBusy } from "./monitor/page-busy";
import { onPageVisible } from "./monitor/page-visibility";
import { takePairingToken } from "./monitor/pairing";
import { createRunnerSource } from "./monitor/runner-source";
import { keepScreenOn } from "./awake/keep-screen-on";
import { keepBackOnPanel } from "./install/back-stays";
import { PanelTaps } from "./install/PanelTaps";
import { browserFullScreen } from "./install/full-screen";
import { MonitorScreen } from "./screen/MonitorScreen";
import { layoutOf } from "./screen/screen-layout";
import "./design/fonts.css";
import "./design/tokens.css";
import "./global.css";

// Netlify builds are demo mode only: no pairing, no runner address (iteration-plan 2026-12-01).
// The runner's install builds with VITE_MONITOR_SOURCE=runner and serves the app over the USB cable.
// The check is written inline on purpose: Vite replaces import.meta.env at build time, so the demo build
// drops the runner branch entirely — no endpoint or token key ships to Netlify (#200039267, demo-build.test.ts).
const source =
  import.meta.env.VITE_MONITOR_SOURCE === "runner"
    ? createRunnerSource({
      fetch: window.fetch.bind(window),
      token: takePairingToken({
        url: () => window.location.href,
        replaceUrl: (next) => window.history.replaceState(null, "", next),
        storage: window.localStorage,
      }),
      // Spike #200039281: check every 2 s; no answer within 3 s is disconnected.
      intervalMs: 2000,
      timeoutMs: 3000,
      now: Date.now,
      onVisible: onPageVisible(document),
      // The open panel follows the runner's version (#200039661): when the runner comes back on another commit, the
      // page reloads into it — not under the PM's finger or over a confirm dialog, and once per commit. Pairing and
      // the preview-opened guard live in local storage, so they survive the reload.
      follower: followRunner({
        pageCommit: import.meta.env.VITE_BUILD_COMMIT,
        storage: window.localStorage,
        reload: () => window.location.reload(),
        isBusy: pageBusy(window, document).isBusy,
      }),
    })
    : createDemoSource(window.location.search);

// The screen stays on while the monitor is in front (#200039344). No tap needed.
keepScreenOn({ wakeLock: "wakeLock" in navigator ? navigator.wakeLock : undefined, onVisible: onPageVisible(document) });

// Back stays on the panel on the R1 (#200039642); on the Flip it leaves like any page (#200039646). The R1 is
// told by screen size and shape, as the layout does. Made after the source: takePairingToken has already wiped
// the #pair= token from the address, so the entry back takes never holds it.
const back = keepBackOnPanel(window.history, window, () => layoutOf(window.innerWidth, window.innerHeight) === "r1");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PanelTaps back={back} fullScreen={browserFullScreen(window)}>
      <MonitorScreen source={source} />
    </PanelTaps>
  </StrictMode>,
);
