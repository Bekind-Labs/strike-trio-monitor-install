// A Dev's own Claude Code session, as the runner sees it before it types into it (#200039290).
//   - Is the Dev at the input prompt? Its screen decides (#200039724, promptOf below): the empty input box, no dialog,
//     and no turn running. A screen that cannot be read counts as not at the prompt: when unknown, nothing is typed.
//     The session-state hook's file (commands/lib/session-state.sh) can be stale — a separate Claude run wrote `ended`
//     (#200039723) — so it no longer decides; it still marks whether a sentence was taken (createTakenWatch).
//   - tmux, on the socket ready starts Dev sessions on (commands/lib/tmux-dev.sh), always with an exact
//     target `=<session>:` — tmux otherwise matches session names by prefix (spike #200039286).
// Why the care: Enter sent while a permission prompt was open picked "Yes" and overwrote a file with no
// human decision (2026-11-27 test).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sessionName } from "./session-stops.ts";

export type ExecFile = (file: string, args: string[], done: (error: Error | null) => void) => void;

export const TMUX_SOCKET = "strike-trio";
// Looked up on every call, like adb: a launchd PATH may not hold Homebrew's folder.
const TMUX_PLACES = ["/opt/homebrew/bin/tmux", "/usr/local/bin/tmux"];
export const findTmux = (): string | null => TMUX_PLACES.find((place) => existsSync(place)) ?? null;

// The hook's state file for this Dev, or null when there is none, it is not the hook's JSON, or it names another session.
function readState(stateDir: string, repo: string, dev: string): Record<string, unknown> | null {
  const session = sessionName(repo, dev);
  try {
    const state = JSON.parse(readFileSync(join(stateDir, `${session}.json`), "utf8")) as Record<string, unknown>;
    return state.session === session ? state : null;
  } catch {
    return null;
  }
}

export type Tmux = { hasSession(session: string): Promise<boolean>; send(session: string, text: string): Promise<void> };

export function createTmux({ bin, exec, socket = TMUX_SOCKET }: { bin: () => string | null; exec: ExecFile; socket?: string }): Tmux {
  function tmux(args: string[]): Promise<void> {
    const file = bin();
    if (file === null) return Promise.reject(new Error("tmux is not installed"));
    return new Promise((resolve, reject) => exec(file, ["-L", socket, ...args], (error) => (error ? reject(error) : resolve())));
  }
  const target = (session: string) => ["-t", `=${session}:`];

  return {
    hasSession: (session) => tmux(["has-session", ...target(session)]).then(
      () => true,
      () => false,
    ),
    async send(session, text) {
      // -l: the sentence as literal text, never read as key names; --: never read as a flag, even "-1 is fine"
      // (#200039699). Enter goes on its own afterwards.
      await tmux(["send-keys", ...target(session), "-l", "--", text]);
      await tmux(["send-keys", ...target(session), "Enter"]);
    },
  };
}

// Is the Dev's own input box what is on screen, and is it empty (#200039548)? The session-state hook does not
// see Claude Code's own dialogs (the survey, usage limit, folder trust…): "PR해" typed while one was open went
// into the dialog. So before typing, the runner reads the screen (`capture-pane -e -p`, styles kept) and types
// only when its bottom is the input box: a `❯` line between two rules, with only footer lines below. It looks
// for the box being there, not for known dialogs being absent, so a dialog not seen yet locks too.
// Claude Code draws its placeholder ("Try …") and its suggested next prompt dim (SGR 2) after `❯`; only text
// that is not dim counts as typed.
export type InputBox = "empty" | "typed" | "absent";

// Terminal escape codes are what these match, so they hold control characters on purpose.
// eslint-disable-next-line no-control-regex
const CSI = /\x1b\[([0-9;?]*)([ -/]*[@-~])/g;
// eslint-disable-next-line no-control-regex
const OSC = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const plain = (line: string) => line.replace(OSC, "").replace(CSI, "");
const isRule = (line: string) => /^─{10,}\s*$/.test(plain(line));
// The box's footer ("⏵⏵ auto mode on …", a PR link) is a line or two; more, or a ❯ below, is something else.
const MAX_FOOTER_LINES = 3;

// The text drawn not dim, from a line with its SGR codes.
function notDim(line: string): string {
  let dim = false;
  let text = "";
  let at = 0;
  const withoutLinks = line.replace(OSC, "");
  for (const match of withoutLinks.matchAll(CSI)) {
    if (!dim) text += withoutLinks.slice(at, match.index);
    at = match.index + match[0].length;
    if (match[2] !== "m") continue;
    for (const code of match[1] === "" ? ["0"] : match[1].split(";")) {
      if (code === "2") dim = true;
      else if (code === "0" || code === "22") dim = false;
    }
  }
  return dim ? text : text + withoutLinks.slice(at);
}

export function inputBoxOf(screen: string): InputBox {
  const lines = screen.split("\n");
  const bottom = lines.findLastIndex(isRule);
  const top = lines.slice(0, Math.max(bottom, 0)).findLastIndex(isRule);
  if (bottom < 0 || top < 0) return "absent";
  const footer = lines.slice(bottom + 1).filter((line) => plain(line).trim() !== "");
  if (footer.length > MAX_FOOTER_LINES || footer.some((line) => plain(line).includes("❯"))) return "absent";
  const inside = lines.slice(top + 1, bottom);
  if (inside.length === 0 || !plain(inside[0]).startsWith("❯")) return "absent";
  if (inside.length > 1) return "typed";
  return notDim(inside[0]).replace("❯", "").trim() === "" ? "empty" : "typed";
}

export type ReadScreen = (session: string) => string | null;
export type ExecSync = (file: string, args: string[]) => string;

// Synchronous, like the state file it joins: the phone's state is built in one go on every poll.
export function createScreenReader({ bin, execSync, socket = TMUX_SOCKET }: { bin: () => string | null; execSync: ExecSync; socket?: string }): ReadScreen {
  return (session) => {
    const file = bin();
    if (file === null) return null;
    try {
      return execSync(file, ["-L", socket, "capture-pane", "-e", "-p", "-t", `=${session}:`]);
    } catch {
      return null; // No session, no server: the screen cannot be read, so nothing is typed.
    }
  };
}

// Is a turn running on the Dev's screen (#200039724)? Mid-turn the empty input box stays on screen — Claude Code takes
// what is typed then into the running turn — and only its footer tells: "esc to interrupt". Only the footer below the
// box counts, never the conversation above it.
const TURN_MARK = "esc to interrupt";

export function turnOnScreen(screen: string): boolean {
  const lines = screen.split("\n");
  const bottom = lines.findLastIndex(isRule);
  return bottom >= 0 && lines.slice(bottom + 1).some((line) => plain(line).includes(TURN_MARK));
}

// at-prompt: the empty input box on screen and no turn running — the only state a sentence is typed in.
// typed: the box is on screen but holds text. The screen decides (#200039724): the hook's file can be stale — a
// separate Claude run wrote `ended` while the Dev sat at the prompt (#200039723) — and a dialog no hook sees takes the
// box off the screen anyway (#200039548).
export type Prompt = "at-prompt" | "typed" | "not-at-prompt";

export function promptOf(readScreen: ReadScreen, repo: string, dev: string): Prompt {
  const screen = readScreen(sessionName(repo, dev));
  if (screen === null || turnOnScreen(screen)) return "not-at-prompt";
  const box = inputBoxOf(screen);
  return box === "empty" ? "at-prompt" : box === "typed" ? "typed" : "not-at-prompt";
}

// The prompts drawn above the input box that are this sentence (#200039724): Claude Code draws a prompt it took as
// `❯ <text>` in the conversation. A long one wraps, so its first line is a start of the sentence.
export function echoesOf(screen: string, say: string): number {
  const lines = screen.split("\n");
  const bottom = lines.findLastIndex(isRule);
  const top = lines.slice(0, Math.max(bottom, 0)).findLastIndex(isRule);
  const above = top < 0 ? lines : lines.slice(0, top);
  return above.filter((line) => {
    // After ❯ a space in the conversation, a no-break space in the box: either counts.
    const typed = /^❯\s+(.*)$/.exec(plain(line).trim())?.[1].trim() ?? "";
    return typed !== "" && (typed === say || (typed.length >= 10 && say.startsWith(typed)));
  }).length;
}

// Did the session take the sentence (#200039688)? A dialog no hook sees (the survey, the usage limit) can take the
// keys while the input box looked empty a moment before. The hook writes a new id on every event, so the mark
// before the send is its id; after the send, a new id from anything but a session starting or ending means a
// prompt went in (UserPromptSubmit, then whatever the turn did — even a turn already over is a new id).
const NOT_A_PROMPT = ["SessionStart", "SessionEnd"];

export function promptMark(stateDir: string, repo: string, dev: string): string | null {
  const id = readState(stateDir, repo, dev)?.id;
  return typeof id === "string" ? id : null;
}

// What is noted before the keys go in: the hook's id, and how often the sentence shows as a prompt above the box.
export type Mark = { id: string | null; say: string; echoes: number };

type TakenWatchOptions = { stateDir: string; readScreen: ReadScreen; now: () => number; sleep: (ms: number) => Promise<void>; waitMs: number; everyMs: number };
export type TakenWatch = (repo: string, dev: string, before: Mark) => Promise<boolean>;

// Taken by the file: a new id from a prompt's event. Taken by the screen, when the file cannot confirm (#200039724):
// the sentence is out of the input box, and a turn runs or the sentence shows as a prompt once more than before.
// A dialog that took the keys does neither.
export function createTakenWatch({ stateDir, readScreen, now, sleep, waitMs, everyMs }: TakenWatchOptions): TakenWatch {
  const byFile = (repo: string, dev: string, before: Mark) => {
    const state = readState(stateDir, repo, dev);
    return state !== null && typeof state.id === "string" && state.id !== before.id && !NOT_A_PROMPT.includes(String(state.event));
  };
  const byScreen = (repo: string, dev: string, before: Mark) => {
    const screen = readScreen(sessionName(repo, dev));
    if (screen === null || inputBoxOf(screen) === "typed") return false;
    return turnOnScreen(screen) || echoesOf(screen, before.say) > before.echoes;
  };
  return async (repo, dev, before) => {
    const until = now() + waitMs;
    while (now() < until) {
      await sleep(everyMs);
      if (byFile(repo, dev, before) || byScreen(repo, dev, before)) return true;
    }
    return false;
  };
}
