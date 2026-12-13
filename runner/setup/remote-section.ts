// REMOTE on the setup page (#200040228): whether a panel off the cable can reach this Mac through the tailnet, why not,
// and — once open — the access rule to paste in the Tailscale admin (text only, the runner calls no API) and a button for
// a new panel key, whose link is shown once, on the Mac only; an R1 is paired over the cable by itself (#200040229).
// Under it, every panel with a key of its own, and REMOVE for each; once open, a way to turn it off again (#200040230).
// Once open, the PIN for remote merge, Accept and Reject, and UNLOCK or RESET on a panel whose three are locked (#200040231).
import type { RemotePanelView, RemoteStatus } from "../remote-access.ts";
import { agoOf } from "./dev-row.ts";
import { answerPage } from "./answer-page.ts";
import { escapeHtml } from "./html.ts";

const TURN_ON = `<form method="post" action="/setup/remote">
  <button type="submit" class="text-button">TURN ON REMOTE ACCESS</button>
  <p class="aside">A panel off the cable reaches this Mac through your tailnet, with a key of its own. The runner itself stays on this Mac only.</p>
</form>`;

const FUNNEL = `<div class="failure" role="alert"><span class="label needs-you">FUNNEL IS ON</span>
<p class="note">Tailscale Funnel puts this Mac on the public internet, where anyone could find the panel's address — so remote access stays off while Funnel is on.
Turn it off with <code>tailscale funnel reset</code> or in the Tailscale menu, then turn remote access on again.</p></div>`;

function closedLine(status: Exclude<RemoteStatus, { state: "on" }>): string {
  switch (status.state) {
    case "off":
      return `<span class="label">OFF</span>`;
    case "funnel-on":
      return FUNNEL;
    case "no-tailscale":
      return `<span class="label">OFF</span>\n<p class="note">Tailscale is not running on this Mac, or not logged in. Remote access needs it.</p>`;
    case "not-understood":
      return `<span class="label needs-you">OFF</span>\n<p class="note">The runner could not read Tailscale, so remote access stays off.${status.said ? ` Tailscale said: <code>${escapeHtml(status.said)}</code>` : ""}</p>`;
    case "unreadable":
      return `<span class="label needs-you">OFF</span>\n<p class="note">The runner could not read whether Funnel is on, so remote access stays off.</p>`;
    case "serve-failed":
      return `<span class="label needs-you">OFF</span>\n<p class="note">Tailscale did not serve the panel inside your tailnet, so remote access stays off.</p>`;
    case "still-served":
      return `<span class="label needs-you">OFF</span>\n<p class="note">The runner is off for remote panels, but Tailscale still serves this Mac's HTTPS to it. Remove it with <code>tailscale serve --https=443 off</code>.</p>`;
    case "port-busy":
      return `<span class="label needs-you">OFF</span>\n<p class="note">Another program on this Mac holds port ${status.port}, where remote panels come in. Close it, then turn remote access on again.</p>`;
  }
}

// Only the owner's devices, only this Mac's HTTPS — replacing the default rule that lets everything reach everything.
function accessRule(ip: string | null, login: string | null): string {
  const rule = { acls: [{ action: "accept", src: [login ?? "YOUR-TAILSCALE-LOGIN"], dst: [`${ip ?? "THIS-MAC-TAILSCALE-IP"}:443`] }] };
  return escapeHtml(JSON.stringify(rule, null, 2));
}

// The PIN is asked for until it is set, then can be changed; the page never shows it. Four boxes, one masked digit
// each (pin-boxes.ts moves between them); they have no name, so the form posts only the hidden pin they fill, and its
// button stays off until all four are filled.
const pinBox = (n: number) =>
  `<input class="pin-box" type="password" inputmode="numeric" pattern="[0-9]" maxlength="1" autocomplete="off" aria-label="Digit ${n} of 4">`;

function pinForm(button: string): string {
  return `<div class="pin-form"><form method="post" action="/setup/remote-pin">
  <div class="pin-boxes" role="group" aria-label="4-digit PIN">${[1, 2, 3, 4].map(pinBox).join("")}</div>
  <input type="hidden" name="pin">
  <button type="submit" class="text-button" disabled>${button}</button>
</form></div>`;
}

function renderPin(pinSet: boolean): string {
  if (pinSet)
    return `<span class="label"><span class="done">PIN SET</span></span>
${pinForm("CHANGE PIN")}
<p class="aside">A panel off the cable that sat untouched for 15 minutes asks for it before merge, Accept or Reject.</p>`;
  return `<span class="label needs-you">SET A PIN</span>
<p class="note">Merge, Accept and Reject from a panel off the cable ask for a 4-digit PIN once it has sat untouched for 15 minutes. Until a PIN is set, they do not run from off the cable.</p>
${pinForm("SET PIN")}`;
}

function renderOpen({ address, ip, login, panels, pinSet }: Extract<RemoteStatus, { state: "on" }>): string {
  const keys = panels.length;
  return `<span class="label"><span class="done">ON</span> · ${keys} PANEL ${keys === 1 ? "KEY" : "KEYS"}</span>
<code>${escapeHtml(address)}</code>
${renderPin(pinSet)}
<form method="post" action="/setup/remote-key">
  <button type="submit" class="text-button">MAKE A PANEL KEY</button>
  <p class="aside">The panel's link is shown once. Open it on the panel; the key stays there.</p>
</form>
<form method="post" action="/setup/remote-off">
  <button type="submit" class="text-button">TURN OFF REMOTE ACCESS</button>
  <p class="aside">Tailscale stops serving this Mac to your tailnet, and it stays off until you turn it on again. Panel keys stay, so nothing needs pairing again.</p>
</form>
<details>
<summary><span class="label act">LET ONLY YOUR DEVICES IN</span></summary>
<p class="note">In the Tailscale admin, Access controls, replace the rule that lets every device reach every port with this one — your devices, this Mac's HTTPS only:</p>
<pre class="acl">${accessRule(ip, login)}</pre>
</details>`;
}

const TAILSCALE_MACHINES = "https://login.tailscale.com/admin/machines";

// Where a panel is: on the cable while the R1 it was paired with over the cable is plugged in (#200040229), else remote
// while it keeps coming in through the tailnet, else not connected — with how long ago it was last seen.
function whereIs(panel: RemotePanelView, onCable: string[]): string {
  if (panel.serial !== null && onCable.includes(panel.serial)) return "ON THE CABLE";
  if (panel.seenAgo === null) return "NOT SEEN YET";
  if (panel.remote) return `<span class="done">REMOTE</span> · ${agoOf(panel.seenAgo)}`;
  return `NOT CONNECTED · LAST SEEN ${agoOf(panel.seenAgo)}`;
}

const idField = (panel: RemotePanelView) => `<input type="hidden" name="id" value="${escapeHtml(panel.id)}">`;

// UNLOCK on a panel whose three locked as it sat untouched — not while it is on the cable, where they need no PIN —
// and RESET on one that took five wrong PINs, wherever it is (#200040231). Nothing while no PIN is set.
const LOCK_LINES = {
  locked: { said: "ACTIONS LOCKED", why: "It sat untouched for 15 minutes. UNLOCK lets it merge, Accept and Reject until it sits untouched again.", button: "UNLOCK" },
  blocked: { said: "WRONG PIN 5 TIMES", why: "Merge, Accept and Reject stay off on it until you reset it here.", button: "RESET" },
};

function renderLock(panel: RemotePanelView, onCable: boolean, pinSet: boolean): string {
  if (!pinSet || panel.lock === "open" || (panel.lock === "locked" && onCable)) return "";
  const { said, why, button } = LOCK_LINES[panel.lock];
  return `<span class="label needs-you">${said}</span><span class="note">${why}</span>
  <form method="post" action="/setup/remote-unlock">${idField(panel)}<button type="submit" class="text-button">${button}</button></form>`;
}

const renderRemotePanel = (panel: RemotePanelView, onCable: string[], pinSet: boolean) => `  <li class="panel"><span class="panel-name">${panel.name === null ? "New panel key" : escapeHtml(panel.name)}</span><span class="label">${whereIs(panel, onCable)}</span>${renderLock(panel, panel.serial !== null && onCable.includes(panel.serial), pinSet)}
  <form method="post" action="/setup/remote-remove">${idField(panel)}<button type="submit" class="text-button">REMOVE</button></form></li>`;

function renderRemotePanels(panels: RemotePanelView[], onCable: string[], pinSet: boolean): string {
  if (panels.length === 0) return `<span class="label">REMOTE PANELS</span>\n<p class="note">No panel has a key of its own yet.</p>`;
  return `<span class="label">REMOTE PANELS</span>
<ul class="panel-list remote-panels">
${panels.map((panel) => renderRemotePanel(panel, onCable, pinSet)).join("\n")}
</ul>
<p class="aside">REMOVE cuts a panel off here at once; then delete it in the Tailscale admin too. The same two steps hand an R1 to another PM, who signs it into their own tailnet from their Mac.</p>`;
}

// onCable: the adb serials of the panels on the cable now.
export function renderRemote(status: RemoteStatus | undefined, onCable: string[] = []): string {
  if (!status) return "";
  const access = status.state === "on" ? renderOpen(status) : `${closedLine(status)}\n${TURN_ON}`;
  const body = `${access}\n${renderRemotePanels(status.panels, onCable, status.pinSet)}`;
  return `<section class="group row" id="remote">
<span class="label row-label">REMOTE</span>
<div class="column remote">
${body}
</div>
</section>`;
}

// The first-time steps show only Funnel's warning: remote access comes after the cable.
export const renderFunnelAlert = (status: RemoteStatus | undefined) => (status?.state === "funnel-on" ? FUNNEL : "");

// The answer to MAKE A PANEL KEY: the only time the key is shown. Nothing keeps it but the panel that opens the link.
export const renderKeyMinted = (link: string) =>
  answerPage(
    "New panel key",
    "NEW PANEL KEY",
    `<p class="note">Open this link on the panel. It is shown once — the runner keeps only a fingerprint of the key.</p>
<code class="key-link">${escapeHtml(link)}</code>`,
    "/setup",
  );

// The answer to REMOVE (#200040230): the key is gone here; the device is cut off for good once it is gone from the tailnet too.
export const renderPanelRemoved = (name: string | null) =>
  answerPage(
    "Panel removed",
    "PANEL REMOVED",
    `<p class="note">${name === null ? "The panel key" : escapeHtml(name)} can no longer reach this Mac: its key is gone.</p>
<p class="note">Also delete it in the Tailscale admin, so it leaves your tailnet: <a href="${TAILSCALE_MACHINES}">Tailscale admin — Machines</a>.</p>`,
    "/setup#remote",
  );
