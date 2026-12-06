// What a Dev's push waits for before the PM session hears it (#200039546): one line per push, written once the
// PM session can act on it — the Dev's report and the Dev's preview. Node built-ins only, like stage-watch.mjs,
// which uses it: Strike Trio copies both files to every project.
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The push line is written anyway this long after the push, saying what did not catch up.
export const PUSH_WAIT_MS = 10 * 60_000;

// strike-trio.json at the project root: addresses only, never secrets. A Dev's preview is taken only as a web
// address — it is fetched.
export function previewOf(repo, dev) {
  try {
    const preview = JSON.parse(readFileSync(join(repo, "strike-trio.json"), "utf8"))?.devs?.[dev]?.preview;
    return typeof preview === "string" && /^https?:\/\/[^\s/]+/.test(preview) ? preview : null;
  } catch {
    return null; // No file or not JSON: a Dev without a preview.
  }
}

// The Dev's last report, as commands/lib/last-message.mjs writes it: when (the "at:" in its header) and what it
// says (the text after the header). null when the Dev never reported or the header has no time.
export function readReport(repo, dev) {
  try {
    const header = /^---\n[\s\S]*?^at: (.+)$[\s\S]*?^---$\n?/m.exec(readFileSync(join(repo, ".strike-trio", "last", `${dev}.md`), "utf8"));
    const at = header ? Date.parse(header[1]) : NaN;
    return Number.isNaN(at) ? null : { at, text: header.input.slice(header.index + header[0].length) };
  } catch {
    return null; // The Dev never reported.
  }
}

export function reportAt(repo, dev) {
  return readReport(repo, dev)?.at ?? null;
}

const VERSION_TIMEOUT_MS = 5000;

// The commit a site serves at /version.txt (commands/lib/wait-preview.sh reads the same file), or null.
export async function readServedVersion(site) {
  try {
    const response = await fetch(`${site.replace(/\/+$/, "")}/version.txt`, { cache: "no-store", signal: AbortSignal.timeout(VERSION_TIMEOUT_MS) });
    if (!response.ok) return null;
    const served = (await response.text()).trim();
    return served && !served.startsWith("<") ? served : null; // An SPA fallback answers with its HTML.
  } catch {
    return null;
  }
}
