// Reads how far each Dev's current story got and writes the PM session's events (#200039545, from #200039419).
// Node built-ins only and no imports from src/ or runner/: Strike Trio copies this file to every project, where
// the PM session's listener (pm-events-listen.mjs) runs it with no monitor runner. The runner runs the same
// watch, passing its own GitHub reader, so the two write the same events file the same way.
//
// A push is told once, when the Dev's report and preview caught up with it (#200039546): one wake-up per push.
// An opened PR is told once its CI is done, read from GitHub — the PR button opens it and the Dev sends no report
// (#200039680, #200040063). Without CI it is told as soon as it is seen open.
//
// A Dev that ended its turn with a message that is not a report is told once per message (#200039689).
//
// The events file <project>/.strike-trio/pm-events.log (git-ignored) holds one line per event:
// "<ISO time>\t<key>\t<text>". The key names the event (pushed:<story>:<commit>, pr:<story>:<pr>,
// merged:<story>:<commit>, asked:<story>:<message id>) and is looked up in the file before writing, so a restart writes nothing twice while a
// re-push after review (a new commit) is a new event.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_STATE_DIR, readAsked } from "./asked-stop.mjs";
import { currentStory } from "./current-story.mjs";
import { appendEvents, PM_EVENTS_FILE, writtenKeys } from "./pm-events-file.mjs";
import { hasPrCi, PR_WAIT_MS, prEventOf, prKey } from "./pr-line.mjs";
import { PUSH_WAIT_MS, previewOf, readServedVersion, reportAt } from "./push-ready.mjs";
import { readTraceDetail } from "./story-trace.mjs";

export { createGhOpenPrReader, createGhPrChecksReader, openPrOf, parseGitHubRemote, PR_WAIT_MS, prChecksOf, prEventOf, remoteUrlOf } from "./pr-line.mjs";
export { PUSH_WAIT_MS, previewOf, readServedVersion, reportAt } from "./push-ready.mjs";
export { currentStory, parseCurrentStory } from "./current-story.mjs";
export { appendEvents, LOCK_STALE_MS, PM_EVENTS_FILE } from "./pm-events-file.mjs";
export { readTraceDetail } from "./story-trace.mjs";

// GitHub is a network ask, like the track card's PR_TTL_MS: a new PR is heard within half a minute.
export const PR_ASK_EVERY_MS = 30_000;

const noChecks = async () => ({ state: "unreadable" });

const TRACK_FILE = /^dev-([a-z0-9][a-z0-9-]*)\.md$/;

// The Devs a project has: one track file each (documents/tracks/dev-<dev>.md). The listener runs without the
// runner's config, so it learns the Devs here.
export function devsOf(repo) {
  try {
    return readdirSync(join(repo, "documents", "tracks"))
      .flatMap((name) => TRACK_FILE.exec(name)?.[1] ?? [])
      .sort();
  } catch {
    return []; // No tracks folder: no Dev to hear.
  }
}

// --- The events.

const short = (sha) => sha.slice(0, 7);

// The merged line: it does not wait for anything. The PR line waits for the PR's CI (prEvent), the push line for
// the Dev's report and preview (pushEventOf).
// A merge is not the story's end: it ends in the state it is in, so the PM session does not read it as done
// (#200039717). The story type is not known here (track file and git only), so every type gets the same words —
// a Feature is Delivered then, a Chore stays Started (#200039700). Text only: the key stays merged:<story>:<commit>.
export function eventsOf(dev, story, trace) {
  if (trace?.trace !== "merged" || trace.sha == null) return [];
  return [{ key: `merged:${story}:${trace.sha}`, text: `${dev}'s #${story} merged (${short(trace.sha)}) — waiting for Accept` }];
}

// report: whether the Dev reported after the push. preview: whether the preview serves the push, or null for a
// Dev without a preview.
function readiness(report, preview) {
  if (report) return preview === null ? "report ready" : preview ? "report and preview ready" : "report ready, preview not confirmed";
  return preview === null ? "report not found" : `report not found, ${preview ? "preview ready" : "preview not confirmed"}`;
}

export function pushEventOf(dev, story, sha, report, preview) {
  return { key: pushKey(story, sha), text: `${dev} pushed #${story} (${short(sha)}) — ${readiness(report, preview)}` };
}

const pushKey = (story, sha) => `pushed:${story}:${sha}`;

// The Dev stopped with a message (asked-stop.mjs): one line per message, keyed by the message's id.
export function askedEventOf(dev, story, id) {
  return { key: `asked:${story}:${id}`, text: `${dev} stopped with a message on #${story}` };
}

// projects: [{ repo, devs }]. readOpenPr(repo, dev) answers { state: "open", number } | { state: "none" } |
// { state: "unreadable" }; it is asked only for a pushed story, at most once per Dev every PR_ASK_EVERY_MS.
// readPrChecks(repo, head) answers the open PR's CI (prChecksOf); it is asked the same way, only for an open PR
// with CI whose line is not yet written. Without it the PR line in a project with CI waits PR_WAIT_MS.
// readPreview(site) answers the commit a preview serves; it is asked only while a push line waits for it.
// stateDir: where the Dev sessions' hook writes their state (session-state.sh).
export function createPmEventWatch({ readTraceDetail: readTrace = readTraceDetail, readOpenPr, readPrChecks = noChecks, readPreview = readServedVersion, stateDir = DEFAULT_STATE_DIR, now = Date.now }) {
  const prs = new Map();
  const checks = new Map();
  // When the watch first saw each push and PR, for one git or GitHub cannot date.
  const seen = new Map();

  // One GitHub ask per key every PR_ASK_EVERY_MS: the runner ticks every 10 s.
  async function askedEvery(asked, key, ask) {
    const last = asked.get(key);
    if (last && now() - last.askedAt < PR_ASK_EVERY_MS) return last.answer;
    const answer = await ask();
    asked.set(key, { answer, askedAt: now() });
    return answer;
  }

  const openPr = (repo, dev) => askedEvery(prs, JSON.stringify([repo, dev]), () => readOpenPr(repo, dev));
  const prChecks = (repo, head) => askedEvery(checks, JSON.stringify([repo, head]), () => readPrChecks(repo, head));

  function firstSeen(repo, eventKey) {
    const key = JSON.stringify([repo, eventKey]);
    if (!seen.has(key)) seen.set(key, now());
    return seen.get(key);
  }

  // The PR line right away without CI, once CI is done, or PR_WAIT_MS after the PR opened when CI's result could
  // not be read; null while it still waits — nothing is written while CI runs.
  async function prEvent(repo, dev, story, pr) {
    if (!hasPrCi(repo)) return prEventOf(dev, story, pr.number);
    const ci = pr.head === undefined ? null : await prChecks(repo, pr.head);
    if (ci?.state === "done") return prEventOf(dev, story, pr.number, ci);
    const openedAt = pr.openedAt ?? firstSeen(repo, prKey(story, pr.number));
    return now() - openedAt >= PR_WAIT_MS ? prEventOf(dev, story, pr.number, "not found") : null;
  }

  // The push line once it is ready to write, or null while it still waits.
  async function pushEvent(repo, dev, story, trace) {
    const pushedAt = trace.at ?? firstSeen(repo, pushKey(story, trace.sha));
    const reported = (reportAt(repo, dev) ?? -Infinity) > pushedAt;
    const site = previewOf(repo, dev);
    const late = now() - pushedAt >= PUSH_WAIT_MS;
    if (!reported && !late) return null; // The report comes first: no preview ask before it.
    const preview = site === null ? null : (await readPreview(site)) === trace.sha;
    if (reported && preview !== false) return pushEventOf(dev, story, trace.sha, true, preview);
    return late ? pushEventOf(dev, story, trace.sha, reported, preview) : null;
  }

  return {
    async tick(projects) {
      for (const { repo, devs } of projects) {
        const written = writtenKeys(join(repo, PM_EVENTS_FILE));
        for (const dev of devs) {
          const story = currentStory(repo, dev);
          if (!story) continue;
          const trace = await readTrace(repo, dev, story.number);
          const pr = trace?.trace === "pushed" ? await openPr(repo, dev) : null;
          const events = eventsOf(dev, story.number, trace);
          if (pr?.state === "open" && !written.has(prKey(story.number, pr.number))) {
            const opened = await prEvent(repo, dev, story.number, pr);
            if (opened) events.push(opened);
          }
          if (trace?.trace === "pushed" && trace.sha && !written.has(pushKey(story.number, trace.sha))) {
            const push = await pushEvent(repo, dev, story.number, trace);
            if (push) events.push(push);
          }
          const asked = readAsked(stateDir, repo, dev);
          if (asked) events.push(askedEventOf(dev, story.number, asked.id));
          appendEvents(repo, events, now());
        }
      }
    },
  };
}
