// Which Devs are stopped and waiting for the PM, and why (#200039297). Read on every phone poll from the
// files commands/lib/session-state.sh writes — small local files, so a stop shows within one poll:
//   <state dir>/<session>.json      — the session's state (permission · question · working · idle · ended)
//   <state dir>/<session>.ask.json  — what a question dialog asks, or what a permission prompt asks to do
//                                    (#200039298), with the id of the state it came with
// It is shown only when its id is the state's id: an earlier question or request never shows in a new one's
// place. Of a question only the questions and option labels are kept; of a permission prompt the hook already
// kept only the command, or the file and how it changes.
//   <state dir>/<session>.wait.json — the hook waiting for the phone's answer to a permission prompt (#200039300),
//                                    with the stop's id and its pid. Only while that hook is alive and waits for
//                                    this very stop can the phone answer it (stop-answers.ts writes the answer).
// A state of answered is a permission prompt closed in the terminal (#200039302): no stop, but the phone says so.
// An idle Dev whose last message is not a report stopped with a message (#200039689, commands/lib/asked-stop.mjs —
// the PM session's events and "확인" read it the same way).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_STATE_DIR, readAsked, sessionName } from "../commands/lib/asked-stop.mjs";
import type { AnsweredAtMac, FileChange, Stop, StopOption, StopQuestion, StopRequest } from "../src/monitor/types.ts";
import type { Project } from "./config.ts";
import type { ReportOf } from "./panel-accept.ts";

// Whether a message stop is the report of the Dev's current report-only Chore (panel-accept.ts, #200039700).
export type ReportOfStop = (product: string, dev: string, id: string) => ReportOf;
const noReports: ReportOfStop = () => null;

export { DEFAULT_STATE_DIR, sessionName };
export const MAX_QUESTION_CHARS = 300;
export const MAX_OPTION_CHARS = 80;
export const MAX_DESCRIPTION_CHARS = 200;
export const MAX_COMMAND_CHARS = 4000;
export const MAX_MESSAGE_CHARS = 4000;

const STOPPED: Record<string, Stop["kind"]> = { permission: "permission", question: "question" };

const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function readJson(path: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(readFileSync(path, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null; // No file (no stop) or not the hook's JSON: shown as not stopped.
  }
}

function asOption(value: unknown): StopOption | null {
  if (!value || typeof value !== "object") return null;
  const { label, description } = value as Record<string, unknown>;
  if (!isText(label)) return null;
  return { label: cut(label, MAX_OPTION_CHARS), ...(isText(description) ? { description: cut(description, MAX_DESCRIPTION_CHARS) } : {}) };
}

function asQuestion(value: unknown): StopQuestion | null {
  if (!value || typeof value !== "object") return null;
  const { question, options, multiSelect } = value as Record<string, unknown>;
  if (!isText(question)) return null;
  const kept = (Array.isArray(options) ? options : []).map(asOption).filter((option): option is StopOption => option !== null);
  return { question: cut(question, MAX_QUESTION_CHARS), options: kept, ...(multiSelect === true ? { multiSelect: true as const } : {}) };
}

// The hook input kept with this very state, or null.
function askedWith(stateDir: string, session: string, id: unknown): Record<string, unknown> | null {
  const ask = readJson(join(stateDir, `${session}.ask.json`));
  if (!ask || !isText(id) || ask.id !== id) return null;
  return ask.input && typeof ask.input === "object" ? (ask.input as Record<string, unknown>) : null;
}

function questionsOf(input: Record<string, unknown> | null): { questions: StopQuestion[]; asked: number } | null {
  const asked = (input?.tool_input as { questions?: unknown } | undefined)?.questions;
  const list = Array.isArray(asked) ? asked : [];
  const questions = list.map(asQuestion).filter((q): q is StopQuestion => q !== null);
  return questions.length > 0 ? { questions, asked: list.length } : null;
}

// What the hook can answer for the phone (permission-wait.mjs): exactly one question, single choice, with options.
function pickable(kept: { questions: StopQuestion[]; asked: number }): boolean {
  const [only] = kept.questions;
  return kept.asked === 1 && kept.questions.length === 1 && !only.multiSelect && only.options.length > 0;
}

const CHANGES: readonly FileChange[] = ["create", "edit", "overwrite"];

// A long command is cut, never silently: more says how much is left in the Dev's terminal.
function requestOf(input: Record<string, unknown> | null): StopRequest | null {
  if (!input) return null;
  const { command, file, change } = input;
  if (isText(command)) {
    return command.length > MAX_COMMAND_CHARS
      ? { kind: "run", command: command.slice(0, MAX_COMMAND_CHARS), more: command.length - MAX_COMMAND_CHARS }
      : { kind: "run", command };
  }
  if (isText(file) && CHANGES.includes(change as FileChange)) return { kind: "file", path: file, change: change as FileChange };
  return null;
}

// Whether a process is still there; signal 0 only asks.
export type IsAlive = (pid: number) => boolean;
export const isAlive: IsAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

// The permission hook waits for this very stop and is still there (permission-wait.mjs).
export function waitsFor(stateDir: string, session: string, id: unknown, alive: IsAlive): boolean {
  const wait = readJson(join(stateDir, `${session}.wait.json`));
  return isText(id) && wait?.id === id && Number.isInteger(wait.pid) && (wait.pid as number) > 0 && alive(wait.pid as number);
}

// A long message is cut, never silently: more says how much is left in the Dev's terminal. The report of a report-only
// Chore says so, to be accepted on the panel (#200039700); once accepted and the Dev moved on, it is no longer a stop.
function messageStopOf(stateDir: string, reportOf: ReportOfStop, product: string, repo: string, dev: string): Stop | null {
  const asked = readAsked(stateDir, repo, dev);
  if (!asked) return null;
  const report = reportOf(product, dev, asked.id);
  if (report === "hidden") return null;
  const more = asked.message.length - MAX_MESSAGE_CHARS;
  const message = more > 0 ? asked.message.slice(0, MAX_MESSAGE_CHARS) : asked.message;
  return { product, dev, kind: "message", since: asked.since, tool: "", id: asked.id, message, ...(more > 0 ? { more } : {}), ...(report ? { report } : {}) };
}

function stopOf(stateDir: string, alive: IsAlive, reportOf: ReportOfStop, product: string, repo: string, dev: string): Stop | null {
  const session = sessionName(repo, dev);
  const state = readJson(join(stateDir, `${session}.json`));
  const kind = typeof state?.state === "string" ? STOPPED[state.state] : undefined;
  if (!state || !kind || !Number.isInteger(state.at)) return messageStopOf(stateDir, reportOf, product, repo, dev);
  const stop: Stop = { product, dev, kind, since: (state.at as number) * 1000, tool: isText(state.tool) ? state.tool : "", ...(isText(state.id) ? { id: state.id } : {}) };
  const input = askedWith(stateDir, session, state.id);
  const waiting = () => waitsFor(stateDir, session, state.id, alive);
  if (kind === "question") {
    const kept = questionsOf(input);
    if (!kept) return stop;
    return { ...stop, questions: kept.questions, ...(pickable(kept) && waiting() ? { answerable: true as const } : {}) };
  }
  const request = requestOf(input);
  return { ...stop, ...(request ? { request } : {}), ...(waiting() ? { answerable: true as const } : {}) };
}

export function readStops(projects: Project[], stateDir: string = DEFAULT_STATE_DIR, alive: IsAlive = isAlive, reportOf: ReportOfStop = noReports): Stop[] {
  return projects
    .flatMap(({ product, repo, devs }) => devs.map((dev) => stopOf(stateDir, alive, reportOf, product, repo, dev)))
    .filter((stop): stop is Stop => stop !== null)
    .sort((a, b) => a.since - b.since);
}

// A permission prompt closed in the terminal with No or Esc (#200039302): permission-wait.mjs writes the state
// answered, dated when it was answered. It lasts until the Dev's next event writes the state again.
function answeredOf(stateDir: string, product: string, repo: string, dev: string): AnsweredAtMac | null {
  const state = readJson(join(stateDir, `${sessionName(repo, dev)}.json`));
  if (state?.state !== "answered" || !Number.isInteger(state.at) || !isText(state.id)) return null;
  return { product, dev, at: (state.at as number) * 1000, id: state.id };
}

export function readAnsweredAtMac(projects: Project[], stateDir: string = DEFAULT_STATE_DIR): AnsweredAtMac[] {
  return projects
    .flatMap(({ product, repo, devs }) => devs.map((dev) => answeredOf(stateDir, product, repo, dev)))
    .filter((answered): answered is AnsweredAtMac => answered !== null);
}

// Each Dev's last question, from .ask.json — kept there until the Dev's next question or permission prompt, so it
// is still there once the question was answered (#200040059). When it was asked comes from its id ("<at>-…",
// session-state.sh). Only the option labels are kept: the runner settles the PM session's pick by them.
export type LastQuestion = { product: string; dev: string; id: string; since: number; labels: string[] };
export const optionLabels = (questions: StopQuestion[] = []) => questions.flatMap((q) => q.options.map((o) => o.label));

function lastQuestionOf(stateDir: string, product: string, repo: string, dev: string): LastQuestion | null {
  const ask = readJson(join(stateDir, `${sessionName(repo, dev)}.ask.json`));
  const at = isText(ask?.id) ? /^(\d+)-/.exec(ask.id)?.[1] : undefined;
  const kept = ask?.input && typeof ask.input === "object" ? questionsOf(ask.input as Record<string, unknown>) : null;
  if (!ask || !at || !kept) return null;
  return { product, dev, id: ask.id as string, since: Number(at) * 1000, labels: optionLabels(kept.questions) };
}

export function readLastQuestions(projects: Project[], stateDir: string = DEFAULT_STATE_DIR): LastQuestion[] {
  return projects
    .flatMap(({ product, repo, devs }) => devs.map((dev) => lastQuestionOf(stateDir, product, repo, dev)))
    .filter((question): question is LastQuestion => question !== null);
}
