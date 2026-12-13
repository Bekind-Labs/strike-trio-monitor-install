// PANELS on the everyday setup page: every panel on the cable by name (#200039962), then the one key they share
// (#200039961) with PAIR AGAIN. The R1 is known from its vendor properties; any other device is "Android phone" and the
// model it gives — no table of model numbers to names. One that has not allowed this Mac cannot be read, so it has no model.
// The page follows the cable by reloading when the list changes (status-line.ts), so this is drawn on the server only.
import type { PanelOnCable, SetupStatus } from "../server.ts";
import { escapeHtml } from "./html.ts";
import { renderR1Tailnet } from "./r1-tailnet.ts";
import { cableOf } from "./status-line.ts";

// A ready panel's name as markup: "Rabbit R1", or "Android phone" and the model it gives.
export const panelName = ({ r1, model }: Pick<PanelOnCable, "r1" | "model">) =>
  r1 ? "Rabbit R1" : `Android phone${model ? ` <code class="model">${escapeHtml(model)}</code>` : ""}`;

// An R1 whose panel app came before claims stays on the token (#200040229); the steps are docs/r1-setup.md's.
const APP_TOO_OLD = `<span class="note needs-you">Update the panel app on this R1 to use it off the cable.</span><span class="note">With it plugged in, run <code>adb uninstall dev.bekind.r1panel</code>, then press PAIR AGAIN: the runner installs the new app.</span>`;

function renderPanel(panel: PanelOnCable): string {
  if (panel.adb === "unauthorized")
    return `  <li class="panel"><span class="panel-name">Android device</span><span class="label">ON THE CABLE · <span class="needs-you">HAS NOT ALLOWED THIS MAC YET</span></span><span class="note">Tap Allow on it.</span></li>`;
  // On an R1, why Tailscale could not be set up on it (#200040226), in the runner's words.
  const tailscale = panel.tailscale ? `<span class="note">${escapeHtml(panel.tailscale)}</span>` : "";
  return `  <li class="panel"><span class="panel-name">${panelName(panel)}</span><span class="label">ON THE CABLE</span>${panel.appTooOld ? APP_TOO_OLD : ""}${tailscale}${renderR1Tailnet(panel)}</li>`;
}

// One key for every panel on the cable: said once under the list, never per panel.
const sharedKey = (count: number) => (count < 2 ? "" : count === 2 ? " · ONE KEY FOR BOTH" : " · ONE KEY FOR EVERY PANEL");

export function renderPanels(status: SetupStatus): string {
  const panels = status.panels ?? [];
  return `<div class="column panels" data-cable="${escapeHtml(cableOf(status))}">
<span class="label">PANELS</span>
<ul class="panel-list">
${panels.map(renderPanel).join("\n")}
</ul>
<span class="label shared-key"><span class="done">PAIRED</span>${sharedKey(panels.length)}</span>
<form method="post" action="/setup/re-pair">
  <button type="submit" class="text-button">PAIR AGAIN</button>
  <p class="aside">Every panel on the cable gets a new key. A panel off the cable stays cut off until you plug it in again.</p>
</form>
</div>`;
}
