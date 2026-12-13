// A Dev that ended its turn with a message that is not a report (#200039689): it stopped to ask the PM — a
// decision only the PM can make, a rule it will not break — though its session reads idle. The panel shows it as
// a stop, the PM events log gets a line, and the PM session's "확인" lists it with what it said.
// Node built-ins only, like stage-watch.mjs and stopped-devs.mjs, which use it: Strike Trio copies them together.
//
// Read from two files the Dev's Stop hook writes under one id (commands/lib/session-state.sh):
//   <state dir>/<repo>-<dev>.json        — the state; idle once the turn ended, working once a new prompt came
//   <repo>/.strike-trio/last/<dev>.md    — the turn's last message, its id in the front matter (last-message.mjs)
// The message counts only when its id is the state's id: a new prompt (working) or a later turn end clears it.
//
// A message stop ends with its story (#200039704): it counts only while the Dev's track has a current story, and only
// if it was written after ready started the Dev on that story — ready's record <repo>/.strike-trio/started/<dev>.json
// (#200039678) names the story and when. Once the story is accepted the track is empty; once the next story is
// assigned, a message from before its ready is old. No record for the current story: the Dev was not started on it.
// A project whose Strike Trio files predate that record (#200039750) has no .strike-trio/started/ at all — its ready
// never writes one. There "no record" says nothing: the message counts while the track has a current story.
//
// A report is not a stop — the push or the PR already shows. The track file's reports begin with a header line:
//   🚀 <dev> — #<story> push 완료      (push report)
//   🔀 <dev> — #<story> PR 열림        (PR report)
// A spike pushes to spike/<story>, not the dev branch (local rule 2026-12-05): nothing shows that push, so its
// report is a message for the PM to carry to the tracker — only a report about pushing its own story's spike branch
// (spike/<the header's story>); another spike branch mentioned in passing does not make a report a message.
//
// Nor is the Dev's reply to the monitor's connection check (#200039963): the check asks it to reply only 확인 / ok,
// which asks the PM nothing. A reply that says anything more still counts — it shows rather than hides.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { currentStory } from "./current-story.mjs";

export const DEFAULT_STATE_DIR = join(homedir(), "Library", "Application Support", "strike-trio", "session-state");

const REPORT_HEADER = /^[ \t]*(?:🚀[ \t]*\S+[ \t]+[—–-][ \t]+#(\d+)[ \t]+push 완료|🔀[ \t]*\S+[ \t]+[—–-][ \t]+#(\d+)[ \t]+PR 열림)/m;

export function isReport(text) {
  const header = REPORT_HEADER.exec(text);
  if (!header) return false;
  const story = header[1] ?? header[2];
  return !new RegExp(`\\bspike/${story}(?!\\d)`).test(text);
}

const CHECK_REPLY = /^\s*(?:확인|ok)[.!]?\s*$/i;

export const isCheckReply = (text) => CHECK_REPLY.test(text);

// The tmux session name ready gives a Dev (commands/lib/tmux-dev.sh) — the hook's files are named after it.
export const sessionName = (repo, dev) => `${basename(repo).replace(/[.:]/g, "_")}-${dev}`;

function readState(stateDir, repo, dev) {
  try {
    const state = JSON.parse(readFileSync(join(stateDir, `${sessionName(repo, dev)}.json`), "utf8"));
    return state && typeof state === "object" ? state : null;
  } catch {
    return null; // No state file: the Dev's session never ran the hook.
  }
}

const FRONT_MATTER = /^---\n([\s\S]*?)^---$\n?/m;

function readLast(repo, dev) {
  try {
    const file = readFileSync(join(repo, ".strike-trio", "last", `${dev}.md`), "utf8");
    const header = FRONT_MATTER.exec(file);
    if (!header || header.index !== 0) return null;
    const id = /^id: (.+)$/m.exec(header[1])?.[1]?.trim();
    return id ? { id, message: file.slice(header[0].length).replace(/\n$/, "") } : null;
  } catch {
    return null; // The Dev never ended a turn with the hook on.
  }
}

const startedDir = (repo) => join(repo, ".strike-trio", "started");

// When ready started the Dev on this story (ms), or null when its record is for another story or unreadable.
// 0 in a project whose ready writes no start record: every message counts as after it.
function startedOn(repo, dev, story) {
  if (!existsSync(startedDir(repo))) return 0;
  try {
    const record = JSON.parse(readFileSync(join(startedDir(repo), `${dev}.json`), "utf8"));
    const at = Date.parse(record?.at);
    return String(record?.story) === String(story) && Number.isFinite(at) ? at : null;
  } catch {
    return null; // No record: ready never started the Dev on a story here.
  }
}

// { dev, id, since (ms), message } while the Dev waits after a message that is not a report, else null.
export function readAsked(stateDir, repo, dev) {
  const state = readState(stateDir, repo, dev);
  if (state?.state !== "idle" || typeof state.id !== "string" || !Number.isInteger(state.at)) return null;
  const last = readLast(repo, dev);
  if (!last || last.id !== state.id || last.message.trim() === "" || isReport(last.message) || isCheckReply(last.message)) return null;
  const story = currentStory(repo, dev);
  const started = story && startedOn(repo, dev, story.number);
  if (started === null || !(state.at * 1000 > started)) return null;
  return { dev, id: state.id, since: state.at * 1000, message: last.message };
}
