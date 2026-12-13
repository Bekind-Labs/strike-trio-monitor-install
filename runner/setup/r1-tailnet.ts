// The R1's Tailscale sign-in under the R1 in PANELS (#200040227): whether it is signed in to this Mac's tailnet, and
// when it is not — or its key is about to expire — the step "Sign the R1 in to Tailscale" with one button. The button
// opens Tailscale's sign-in in this Mac's browser (r1-sign-in.ts); the link itself never reaches this page.
import type { R1Tailnet } from "../r1-sign-in.ts";
import type { PanelOnCable } from "../server.ts";
import { escapeHtml } from "./html.ts";

// Where key expiry is turned off for one machine; that choice stays the PM's.
const ADMIN_MACHINES = "https://login.tailscale.com/admin/machines";
const ON_THIS_MAC = "Tailscale's sign-in in this Mac's browser. Press Connect there.";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const label = (state: string) => `<span class="label">TAILSCALE · ${state}</span>`;

function step(serial: string, note: string, button: string, why: string | undefined, after = ""): string {
  return `<form method="post" action="/setup/r1-sign-in">
  <input type="hidden" name="serial" value="${escapeHtml(serial)}">
  <p class="tailnet-step">Sign the R1 in to Tailscale</p>
  <p class="note">${note}</p>
  <button type="submit" class="text-button">${button}</button>${why ? `\n  <p class="note needs-you">${escapeHtml(why)}</p>` : ""}${after}
</form>`;
}

function render(tailnet: R1Tailnet, serial: string, why: string | undefined): string {
  switch (tailnet.state) {
    case "signed-out":
      return label(`<span class="needs-you">NOT SIGNED IN</span>`) + step(serial, `Opens ${ON_THIS_MAC}`, "SIGN IN ON THIS MAC", why);
    case "other-tailnet":
      return (
        label(`<span class="needs-you">ANOTHER TAILNET</span>`) +
        step(serial, `The R1 is signed in to another tailnet, one this Mac is not in. The button signs it out over the cable, then opens ${ON_THIS_MAC}`, "SIGN OUT, THEN SIGN IN ON THIS MAC", why)
      );
    case "mac-unknown":
      return label("SIGNED IN") + `<span class="note">Start Tailscale on this Mac to see whether the R1 is in its tailnet.</span>`;
    case "signed-in": {
      const name = `<code>${escapeHtml(tailnet.name)}</code>`;
      if (!tailnet.expires || !tailnet.expiresSoon)
        return label(`<span class="done">SIGNED IN</span>`) + `<span class="note">${name} · ${tailnet.expires ? `Key expires ${day(tailnet.expires)}` : "Key never expires"}</span>`;
      const expires = day(tailnet.expires);
      const admin = `\n  <p class="aside">Or turn off key expiry for it in the <a href="${ADMIN_MACHINES}" target="_blank" rel="noopener noreferrer">Tailscale admin console</a>.</p>`;
      return label(`<span class="needs-you">KEY EXPIRES ${expires.toUpperCase()}</span>`) + step(serial, `Its key expires ${expires}. Signing in again gives it a new one: opens ${ON_THIS_MAC}`, "SIGN IN ON THIS MAC", why, admin);
    }
  }
}

// Nothing on a phone, or on an R1 whose tailnet has not been read.
export const renderR1Tailnet = ({ serial, tailnet, signIn }: PanelOnCable): string => (tailnet ? render(tailnet, serial, signIn) : "");
