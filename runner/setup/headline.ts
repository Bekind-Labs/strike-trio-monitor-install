// The headline and the notices under it (#200039961): one line that says whether the monitor is working, then the
// things to know — UPDATE WAITING (#200039760), OUT OF DATE and VERSION UNKNOWN (#200039761) — in the runner's own words.
import type { SetupStatus } from "../server.ts";
import { escapeHtml, listOf, short } from "./html.ts";
import { cannotTellSentence, outOfDateSentence } from "./project-files.ts";
import { rowStateOf } from "./dev-row.ts";
import { describeSetupStatus } from "./status-line.ts";

type Notice = { label: string; html: string };

const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const thingsToKnow = (n: number) => (n === 0 ? "" : ` ${COUNT[n] ?? n} thing${n === 1 ? "" : "s"} to know.`);

// "FBK’s lumi" for every Dev the setup status says is stopped — only a stopped Dev holds an update.
const stoppedDevs = ({ projects = [] }: SetupStatus) =>
  projects.flatMap(({ product, devs }) => devs.filter((dev) => dev.stopped).map((dev) => `${escapeHtml(product)}’s ${escapeHtml(dev.name)}`));

function noticesOf(status: SetupStatus): Notice[] {
  const { update, projectFiles = [] } = status;
  const named = (kind: string) => projectFiles.filter((p) => p.status === kind).map((p) => escapeHtml(p.product));
  const stopped = stoppedDevs(status);
  const waiting: Notice[] = update?.held
    ? [{ label: "UPDATE WAITING", html: `Runner <code>${short(update.held)}</code> installs when no Dev is stopped${stopped.length ? ` — ${listOf(stopped)} ${stopped.length === 1 ? "is" : "are"} stopped` : ""}.` }]
    : [];
  const outOfDate = named("out-of-date").map((product) => ({
    label: "OUT OF DATE",
    html: outOfDateSentence(product),
  }));
  const unknown = named("unknown");
  const cannotTell: Notice[] = unknown.length
    ? [{ label: "VERSION UNKNOWN", html: cannotTellSentence(unknown) }]
    : [];
  return [...waiting, ...outOfDate, ...cannotTell];
}

// The line under "Everything is working" counts the panels the runner reaches (#200039962): both, all of them, or the one.
function pairedLine({ panels = [] }: SetupStatus): string {
  const reached = panels.filter(({ adb }) => adb === "device").length;
  if (reached === 2) return "Both panels are on the cable and paired.";
  if (reached > 2) return `All ${(COUNT[reached] ?? String(reached)).toLowerCase()} panels are on the cable and paired.`;
  return "The panel is paired.";
}

// The Dev half of working (#200040116), from each Dev's last sentence — a stop or a HELD sentence does not change it,
// the Dev rows say so. Nothing before the first sentence, and nothing when a last sentence was not taken.
function devsLine({ projects = [] }: SetupStatus): string {
  const sentences = projects.flatMap(({ devs }) => devs.map((dev) => dev.sentence));
  const sent = sentences.filter((sentence) => sentence !== undefined);
  if (sent.length === 0 || sent.some(({ result }) => result !== "reached")) return "";
  return sent.length === sentences.length ? " The last sentence reached each Dev." : " The last sentence reached each Dev that was sent one.";
}

// The Devs whose row says NOT TAKEN (#200039963): "lumi", or "FBK’s lumi" once more than one project is registered.
function notTakenDevs({ projects = [] }: SetupStatus): string[] {
  const named = (product: string, dev: string) => (projects.length > 1 ? `${product}’s ${dev}` : dev);
  return projects.flatMap(({ product, devs }) => devs.filter((dev) => rowStateOf(dev) === "not-taken").map((dev) => named(product, dev.name)));
}

// Working: a panel is on the cable, the R1 app (if any) is in, and every Dev took its last sentence. The panel comes
// first: a panel the runner cannot reach says so before any Dev.
function headlineOf(status: SetupStatus): { mark: string; title: string; line: string } {
  if (status.adb !== "device" || status.r1App) {
    const title = status.adb === "device" ? "The R1 panel app could not be installed" : "The runner cannot reach the panel";
    return { mark: "NEEDS YOU", title, line: describeSetupStatus(status) };
  }
  const notTaken = notTakenDevs(status);
  if (notTaken.length === 1) return { mark: "NEEDS YOU", title: `${notTaken[0]} didn’t take the last sentence`, line: `The runner sent it, but ${notTaken[0]}’s session did not take the keys. It has to be sent again.` };
  if (notTaken.length > 1) return { mark: "NEEDS YOU", title: `${listOf(notTaken)} didn’t take the last sentence`, line: "The runner sent them, but their sessions did not take the keys. Each has to be sent again." };
  return { mark: "ALL CONNECTED", title: "Everything is working", line: pairedLine(status) + devsLine(status) };
}

const CHECK = `<svg class="mark-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="m8 12.5 2.7 2.7L16 9.8"/></svg>`;

export function renderHeadline(status: SetupStatus): string {
  const notices = noticesOf(status);
  const { mark, title, line } = headlineOf(status);
  const working = mark === "ALL CONNECTED";
  const list = notices.length
    ? `\n<ul class="notices">\n${notices.map(({ label, html }) => `  <li><span class="notice-label"><span class="chip">${label}</span></span><span class="notice-text">${html}</span></li>`).join("\n")}\n</ul>`
    : "";
  return `<header class="headline">
<span class="label ${working ? "done" : "needs-you"}">${working ? CHECK : ""}${mark}</span>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(line)}${thingsToKnow(notices.length)}</p>
</header>${list}`;
}
