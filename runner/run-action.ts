// Runs a next action when the phone's button is pressed (#200039291). The phone sends only an id; what
// runs is whatever the PM session set for that id, checked again here before anything opens
// (conditions from the security review #200039267):
//   - the id must be pending now for a registered project's Dev (read fresh, not from the last poll);
//   - it runs once: ids that opened are kept in <config dir>/runs.log, which survives a restart. Only an
//     open that succeeded is written there, so a failed open can be tried again with the same button — and so can a
//     command that opened and then ended in ❌, once it marked its run failed in the project's ran file (#200040238);
//   - one press is handled at a time — a press while another is opening is refused as busy;
//   - the command must be ready-, approve-and-merge- or decline-<dev>.command, with <dev> a registered
//     Dev, and its real path (links resolved) must sit directly in the project's own commands folder;
//   - it is opened as a Finder double-click would (`open <path>`, start.ts), with no shell and nothing
//     from the phone on the command line.
// A sentence to a Dev (#200039290) or the PM session's reply to a Dev's question (#200039301) goes the same way —
// pending now, once, one at a time — and is then typed, or held while the Dev is busy (#200039724), by dev-sentences.ts.
// A decline (#200039292) is not opened in Terminal: the runner runs it itself, `/bin/bash <path> --yes <sha>
// --pr <number>`, because only its exit code says whether the review was submitted. The sha must be 64
// lower-case hex digits and the PR a positive integer before anything is called; no shell is involved.
// Only when it submitted does "PR 리뷰 읽고 반영해줘" go to the Dev — at once if the Dev is at the input
// prompt, otherwise held (held-sentences.ts) and sent by deliverHeld() once the Dev is.
// A decline double-clicked in Finder (#200039727) submits on the PM's fingerprint and leaves tell_dev in its ran file;
// the runner then holds the same sentence the same way (pickUpFinderDeclines, from deliverHeld), once per button.
// One from before this runner started is logged as not sent — the same rule as held sentences across a restart.
// The run log records what ran — never the token.
import { execFile } from "node:child_process";
import { appendFileSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import type { HeldSentence, LastRun, NextAction } from "../src/monitor/types.ts";
import { DECLINE_WAIT_MS, isSha256, type ActionError, type ActionResponse } from "../src/monitor/wire.ts";
import type { Project } from "./config.ts";
import { createDevSentences, type DevSession, type LastSentence, type SetupHeld } from "./dev-sentences.ts";
import { finderDeclines } from "./finder-declines.ts";
import type { Held } from "./held-sentences.ts";
import { COMMANDS, isDecline, type Log, type Pending } from "./next-actions.ts";


export type OpenCommand = (path: string) => Promise<void>;
export type ExecFile = (file: string, args: string[], done: (error: Error | null) => void) => void;


// `open <path>` is what a Finder double-click does: the .command opens in Terminal, where the PM sees its
// output as before. The path is the only argument.
export const openLikeFinder =
  (run: ExecFile): OpenCommand =>
  (path) =>
    new Promise((resolve, reject) => run("/usr/bin/open", [path], (error) => (error ? reject(error) : resolve())));

// Runs a file with arguments, no shell; resolves to its exit code, or null when it could not run or was stopped.
// decline waits on gh: DECLINE_WAIT_MS is far past a normal submit, and a hung one should not hold the run path.
export type RunFile = (file: string, args: string[]) => Promise<number | null>;


export const runWithoutShell: RunFile = (file, args) =>
  new Promise((resolve) =>
    execFile(file, args, { timeout: DECLINE_WAIT_MS }, (error) => {
      if (!error) return resolve(0);
      const code = (error as NodeJS.ErrnoException & { code?: unknown }).code;
      resolve(typeof code === "number" ? code : null);
    }),
  );

// What decline's exit code means (commands/decline-<dev>.command): 3 the body changed or is gone, 4 the open PR
// is not the one shown. Anything else that is not 0 is a failure the PM retries.
const DECLINE_EXIT: Record<number, ActionError> = { 3: "review-changed", 4: "pr-changed" };

export const APPLY_REVIEW = "PR 리뷰 읽고 반영해줘";
// What ran from the panel, one JSON line each, in the runner's config dir.
export const runLogOf = (configDir: string) => join(configDir, "runs.log");

export type RunRecord = { at: string; product: string; dev: string; id: string } & ({ command: string } | { say: string });

type Options = {
  configDir: string;
  projects: () => Project[];
  reader: { pending(projects: Project[]): Pending[] };
  open: OpenCommand;
  runFile?: RunFile;
  devSession: DevSession;
  now: () => number;
  log: Log;
};

export function readRecords(file: string): RunRecord[] {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return []; // Nothing has run yet.
  }
  return text.split("\n").flatMap((line) => {
    try {
      const record = JSON.parse(line) as RunRecord;
      return typeof record.id === "string" ? [record] : [];
    } catch {
      return []; // A torn or blank line: skip it, keep the rest.
    }
  });
}

// The file to open, or null when the command is not one this project's Dev may run.
function allowedPath(action: NextAction & { kind: "command" }, project: Project): string | null {
  if (!project.devs.includes(action.dev)) return null;
  if (!COMMANDS.some((command) => action.command === `${command}-${action.dev}.command`)) return null;
  if (action.command.includes("/") || action.command.includes("..")) return null;
  try {
    const folder = join(realpathSync(project.repo), "commands");
    const file = realpathSync(join(folder, action.command));
    // Links are resolved first, so a link to a file elsewhere — or a commands folder that is a link — fails here.
    return dirname(file) === folder && statSync(file).isFile() ? file : null;
  } catch {
    return null; // missing
  }
}

export function createActionRunner({ configDir, projects, reader, open, runFile = runWithoutShell, devSession, now, log }: Options): {
  run(id: string, reviewSha?: string): Promise<ActionResponse>;
  hasRun(id: string): boolean;
  lastRun(): LastRun | null;
  held(): HeldSentence[];
  deliverHeld(): Promise<void>;
  lastSentences(): LastSentence[];
  sendTest(product: string, dev: string): Promise<ActionResponse>;
  checkOnce(project: Project, dev: string): Promise<"reached" | "held">;
  heldForSetup(): SetupHeld[];
} {
  const runLog = runLogOf(configDir);
  // The command writes whole seconds: one from the second this runner started counts as after it.
  const startedAt = Math.floor(now() / 1000) * 1000;
  let opening = false;
  const inRunLog = (id: string) => readRecords(runLog).some((record) => record.id === id);
  // A command opened from here that ended in ❌ marked its run failed (#200040238): its record no longer holds, so the
  // button shows again and can be pressed. Only the command itself writes that mark, in the project's own folder.
  const ranAgainAllowed = (id: string) => reader.pending(projects()).some(({ action, failedRun }) => action.id === id && failedRun === true);
  const hasRun = (id: string) => inRunLog(id) && !ranAgainAllowed(id);

  function record(at: { dev: string; id: string }, what: { command: string } | { say: string }, product: string) {
    const line: RunRecord = { at: new Date(now()).toISOString(), product, dev: at.dev, id: at.id, ...what };
    appendFileSync(runLog, JSON.stringify(line) + "\n", { mode: 0o600 });
  }
  const sentences = createDevSentences({ configDir, projects, devSession, record, now, log });

  // Holds the sentence for each Finder decline not handled yet (#200039727); the run log keeps it handled across restarts.
  function pickUpFinderDeclines() {
    for (const { project, dev, told } of finderDeclines(projects())) {
      const id = `${told.action}:finder`;
      if (inRunLog(id)) continue;
      record({ dev, id }, { command: `decline-${dev}.command` }, project.product);
      if (told.at < startedAt) {
        log(`⚠️ “${APPLY_REVIEW}” to ${project.product} · ${dev} after the Finder decline on PR #${told.pr} (${new Date(told.at).toISOString()}) — it was submitted before the runner started. Not sent.`);
        continue;
      }
      log(`▶️ Review on PR #${told.pr} submitted from Finder — telling ${project.product} · ${dev} (next action ${told.action})`);
      sentences.hold({ product: project.product, repo: project.repo, dev, say: APPLY_REVIEW, since: now(), action: told.action, record: `${told.action}:apply` });
    }
  }

  async function decline(action: NextAction & { kind: "command" }, project: Project, path: string, reviewSha: string | undefined): Promise<ActionResponse> {
    const target = `${action.command} for ${project.product} · ${action.dev}`;
    if (!isSha256(reviewSha)) {
      log(`⚠️ Refused ${target}: the review sha is not 64 lower-case hex digits`);
      return { ok: false, error: "bad-request" };
    }
    if (action.pr === null || !Number.isInteger(action.pr) || action.pr <= 0) {
      log(`⚠️ Refused ${target}: the next action names no PR`);
      return { ok: false, error: "not-allowed" };
    }
    const code = await runFile("/bin/bash", [path, "--yes", reviewSha, "--pr", String(action.pr)]);
    if (code !== 0) {
      log(`❌ ${target} did not submit (exit ${code ?? "none"})`);
      return { ok: false, error: (code !== null && DECLINE_EXIT[code]) || "failed" };
    }
    record(action, { command: action.command }, project.product);
    log(`▶️ Submitted the review on PR #${action.pr} — ${target} (next action ${action.id})`);
    const held: Held = { product: project.product, repo: project.repo, dev: action.dev, say: APPLY_REVIEW, since: now(), action: action.id, record: `${action.id}:apply` };
    sentences.hold(held);
    await sentences.deliver(held);
    return { ok: true };
  }

  async function runPending({ action, project }: Pending, reviewSha: string | undefined): Promise<ActionResponse> {
    if (reviewSha !== undefined && !isDecline(action)) return { ok: false, error: "bad-request" };
    if (action.kind === "say" || action.kind === "answer") return sentences.send(action, project);
    if (action.kind !== "command") return { ok: false, error: "not-supported-yet" };
    const path = allowedPath(action, project);
    const target = `${action.command} for ${project.product} · ${action.dev}`;
    if (path === null) {
      log(`⚠️ Refused ${target}: not on the allowlist`);
      return { ok: false, error: "not-allowed" };
    }
    if (isDecline(action)) return decline(action, project, path, reviewSha);
    try {
      await open(path);
    } catch (error) {
      log(`❌ Could not open ${target}: ${String(error)}`);
      return { ok: false, error: "failed" };
    }
    record(action, { command: action.command }, project.product);
    log(`▶️ Ran ${target} (next action ${action.id})`);
    return { ok: true };
  }

  return {
    async run(id, reviewSha) {
      if (opening) return { ok: false, error: "busy" };
      if (hasRun(id)) return { ok: false, error: "already-ran" };
      const found = reader.pending(projects()).find(({ action }) => action.id === id);
      if (!found) return { ok: false, error: "not-pending" };
      opening = true;
      try {
        return await runPending(found, reviewSha);
      } finally {
        opening = false;
      }
    },
    hasRun,
    held: sentences.held,
    lastSentences: sentences.lastSentences,
    sendTest: sentences.sendTest,
    checkOnce: sentences.checkOnce,
    heldForSetup: sentences.heldForSetup,
    async deliverHeld() {
      pickUpFinderDeclines();
      await sentences.deliverAll();
    },
    lastRun() {
      const last = readRecords(runLog).at(-1);
      if (!last) return null;
      const what = "say" in last ? { say: last.say } : { command: last.command };
      return { product: last.product, dev: last.dev, ...what, at: Date.parse(last.at) };
    },
  };
}
