// Puts the runner's parts together (#200039282): config, pairing token, the cable watch and the
// HTTP server bound to 127.0.0.1 only. main.ts calls this with the real adb; tests with a fake one.
// With an updater (#200039314 — only when launchd runs it), it also follows the branch in config.json.
import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { createAdbWatch, type RunAdb } from "./adb-watch.ts";
import { loadConfig, loadProjects, saveBranch, type Project } from "./config.ts";
import { createJellyBrowser, evaluateOverDevtools, fetchDevtoolsJson } from "./jelly-devtools.ts";
import { createR1AppInstaller, downloadR1App, type InstallR1App } from "./r1-app.ts";
import { createFullScreenKeeper } from "./r1-full-screen.ts";
import { openPairingStore } from "./pairing-store.ts";
import { createNextActionReader, type Log } from "./next-actions.ts";
import { createRunnerServer } from "./server.ts";
import { createPreviewOpens } from "./preview-opens.ts";
import { createActionRunner, openLikeFinder, runWithoutShell, type OpenCommand, type RunFile } from "./run-action.ts";
import { readAsked } from "../commands/lib/asked-stop.mjs";
import { DEFAULT_STATE_DIR, isAlive, readAnsweredAtMac, readStops, sessionName } from "./session-stops.ts";
import { createStopAnswerer, withAdvice } from "./stop-answers.ts";
import { createScreenReader, createTakenWatch, createTmux, echoesOf, findTmux, promptMark, promptOf, type ReadScreen, type Tmux } from "./dev-session.ts";
import { containsCommit, readCommitAt, readTraceDetail as readGitTraceDetail, type ReadTraceDetail } from "./git-trace.ts";
import type { ReadCi } from "./github-ci.ts";
import type { ReadChangesRequested, ReadOpenPr, ReadPr } from "./github-pr.ts";
import type { FetchLastComment, FetchLatestComment, FetchStatus, FetchType } from "./tracker-boot.ts";
import { createPmEventWatch, readNotListening } from "./pm-events.ts";
import { readyAt, readyStopped } from "./ready-time.ts";
import { createStageBook, currentStory, readTracks } from "./tracks.ts";
import { createPreviewWait, createVersionReader, type ReadVersion } from "./preview-wait.ts";
import { createAcceptanceWait } from "./acceptance-wait.ts";
import { createAcceptanceOpens } from "./acceptance-opens.ts";
import { TAKEN_WAIT_MS } from "../src/monitor/wire.ts";
import { createPanelAccept } from "./panel-accept.ts";
import { runAcceptHelper, runRejectHelper, type RunAcceptHelper } from "./accept-helper.ts";
import { createPanelReject } from "./panel-reject.ts";
import { readyFileOf } from "./ready-file.ts";
import { openMacSideStories } from "./mac-side.ts";
import { openStoryPages } from "./story-pages.ts";
import { createMacKeys, runTool, type RunTool } from "./mac-keys.ts";
import type { Updater } from "./updater.ts";
import type { NextAction } from "../src/monitor/types.ts";

export const UPDATE_INTERVAL_MS = 60_000;
export const PM_EVENT_INTERVAL_MS = 10_000;
// How often the runner asks which Mac keys' apps are installed (#200039686): an app installed or removed shows within it.
export const MAC_KEYS_INTERVAL_MS = 60_000;
const WATCH_INTERVAL_MS = 2000; // spike #200039281: back ~1 s after re-plugging, ~3 s until the phone is green
// How often a held sentence (#200039292) checks whether its Dev is at the input prompt: as often as the phone asks.
const HELD_INTERVAL_MS = 2000;
// How often the runner looks at a Dev's state file after typing, for the prompt the session took (#200039688).
const TAKEN_CHECK_MS = 250;
// A screen read blocks the poll it is in: a tmux that does not answer by then counts as unreadable.
const SCREEN_READ_TIMEOUT_MS = 1000;

export type Runner = { server: http.Server; port: number; stop(): Promise<void> };

function builtCommit(distDir: string): string {
  try {
    return readFileSync(join(distDir, "version.txt"), "utf8").trim();
  } catch {
    return "unknown";
  }
}

// fetchStatus asks Tracker Boot (main.ts gives the real one); without it every current story shows "Status unknown".
// fetchType asks it whether a story is a Chore (#200039700); without it no Chore waits on Accept before Delivered.
// readPr asks GitHub whether a pushed story's PR is open (#200039384; main.ts gives the real one); without it
// a pushed card stops at "Pushed". readCi asks GitHub how an open PR's CI is going (#200039303; main.ts gives the
// real one); without it the card stays at "PR open". fetchLastComment (Tracker Boot) and readChangesRequested (GitHub)
// say when the PM last gave feedback (#200039665; main.ts gives the real ones); without them the card follows the push.
// fetchLatestComment gives the PM's latest comment for REJECT? (#200039728); without it REJECT? shows no comment.
// readTraceDetail reads how far the story got from the project's git, with the commit (#200039379, #200039419);
// tests swap it for a fake. readOpenPr gives readPr's answer with the PR number, for the PM session's events
// file (#200039419); without readOpenPr no PR event is written.
// readVersion asks a Dev's preview (#200039304) or a project's acceptance (#200039305) which commit it serves;
// tests swap it for a fake.
// log takes why a next action file was not shown (#200039288).
// openCommand opens a command a button press runs (#200039291): `open <path>` by default; the e2e runs it with bash.
// stateDir is where the session-state hook writes (#200039297); tests give a temporary one.
// tmux types a sentence into a Dev session (#200039290): the strike-trio socket by default; tests give a fake,
// the e2e a socket of its own.
// runFile runs decline from the phone (#200039292): bash with arguments, no shell; tests record instead.
// readScreen reads a Dev's screen before anything is typed (#200039548): tmux's capture-pane by default.
// runMacTool runs osascript and open for the Mac keys (#200039686); tests record instead.
// heldIntervalMs is how often a held sentence checks its Dev; tests shorten it.
type StartOptions = { configDir: string; distDir: string; adb: RunAdb; port?: number; updater?: Updater; fetchStatus?: FetchStatus; fetchType?: FetchType; readPr?: ReadPr; readCi?: ReadCi; fetchLastComment?: FetchLastComment; fetchLatestComment?: FetchLatestComment; readChangesRequested?: ReadChangesRequested; readTraceDetail?: ReadTraceDetail; readOpenPr?: ReadOpenPr; readVersion?: ReadVersion; log?: Log; openCommand?: OpenCommand; stateDir?: string; tmux?: Tmux; readScreen?: ReadScreen; runFile?: RunFile; runMacTool?: RunTool; heldIntervalMs?: number; takenWaitMs?: number; runAccept?: RunAcceptHelper; runReject?: RunAcceptHelper; installR1App?: InstallR1App };

const noStatus: FetchStatus = async () => null;
const noType: FetchType = async () => null;
const noOpenPr: ReadOpenPr = async () => ({ state: "none" });

export async function startRunner({ configDir, distDir, adb, port, updater, fetchStatus = noStatus, fetchType = noType, readPr, readCi, fetchLastComment, fetchLatestComment, readChangesRequested, readTraceDetail = readGitTraceDetail, readOpenPr = noOpenPr, readVersion = createVersionReader(globalThis.fetch), log = console.warn, openCommand = openLikeFinder((file, args, done) => execFile(file, args, done)), stateDir = DEFAULT_STATE_DIR, tmux = createTmux({ bin: findTmux, exec: (file, args, done) => execFile(file, args, done) }), readScreen = createScreenReader({ bin: findTmux, execSync: (file, args) => execFileSync(file, args, { encoding: "utf8", timeout: SCREEN_READ_TIMEOUT_MS }) }), runFile = runWithoutShell, runMacTool = runTool, heldIntervalMs = HELD_INTERVAL_MS, takenWaitMs = TAKEN_WAIT_MS, runAccept = runAcceptHelper, runReject = runRejectHelper, installR1App = createR1AppInstaller({ download: downloadR1App }) }: StartOptions): Promise<Runner> {
  const pairing = openPairingStore(configDir);
  const commit = builtCommit(distDir);
  const listenPort = port ?? loadConfig(configDir).port;
  const stages = createStageBook({ fetchStatus, fetchType, readTrace: readTraceDetail, readPr, readCi, fetchLastComment, readChangesRequested, readyAt, readyStopped, fetchLatestComment, readCommitAt, previewWait: createPreviewWait({ readVersion, now: Date.now }), acceptanceWait: createAcceptanceWait({ readVersion, contains: containsCommit, now: Date.now }), now: Date.now });
  // "PR해" carries the commit the Dev pushed for its current story (#200039563), from the same trace as its card.
  const pushedSha = (repo: string, dev: string) => {
    const story = currentStory(repo, dev);
    return story ? stages.pushedShaOf({ repo, dev }, story.number) : null;
  };
  // Stories whose "PR해" had nothing to see on screen, kept until long accepted (#200039690).
  const macSide = openMacSideStories(configDir);
  // The page each story's "PR해" opened its preview on, for its acceptance after the merge (#200039691).
  const storyPages = openStoryPages(configDir);
  const nextActions = createNextActionReader({ log, pushedSha, macSide: macSide.note, storyPage: storyPages.note });
  const promptOfDev = (repo: string, dev: string) => promptOf(readScreen, repo, dev);
  const atPrompt = (repo: string, dev: string) => promptOfDev(repo, dev) === "at-prompt";
  const taken = createTakenWatch({ stateDir, readScreen, now: Date.now, sleep: (ms) => new Promise((done) => setTimeout(done, ms)), waitMs: takenWaitMs, everyMs: TAKEN_CHECK_MS });
  const mark = (repo: string, dev: string, say: string) => {
    const screen = readScreen(sessionName(repo, dev));
    return { id: promptMark(stateDir, repo, dev), say, echoes: screen === null ? 0 : echoesOf(screen, say) };
  };
  const actions = createActionRunner({ configDir, projects: () => loadProjects(configDir), reader: nextActions, open: openCommand, runFile, devSession: { atPrompt, tmux, mark, taken }, now: Date.now, log: console.log });
  const answers = createStopAnswerer({ stateDir, projects: () => loadProjects(configDir), alive: isAlive, readScreen, log: console.log });
  const previewOpens = createPreviewOpens({ projects: () => loadProjects(configDir) });
  const acceptanceOpens = createAcceptanceOpens({ projects: () => loadProjects(configDir) });
  // The id of a Dev's message stop now (#200039689): a report-only Chore's Accept names it (#200039700).
  const askedOf = (product: string, dev: string) => {
    const project = loadProjects(configDir).find((p) => p.product === product && p.devs.includes(dev));
    return project ? (readAsked(stateDir, project.repo, dev)?.id ?? null) : null;
  };
  const panelAccept = createPanelAccept({ projects: () => loadProjects(configDir), cardOf: stages.cardOf, fetchStatus, fetchType, askedOf, isOpened: acceptanceOpens.isOpened, isMacSide: macSide.has, now: Date.now, log: console.log, runAccept });
  // A panel Reject runs the Dev's ready as Finder would (#200039728); ready-guard decides whether the Dev starts.
  const openReady = async (project: Project, dev: string) => {
    const file = readyFileOf(project, dev);
    if (file === null) return false;
    try {
      await openCommand(file);
      return true;
    } catch {
      return false;
    }
  };
  const panelReject = createPanelReject({ projects: () => loadProjects(configDir), cardOf: stages.cardOf, fetchStatus, isOpened: acceptanceOpens.isOpened, isMacSide: macSide.has, runReject, openReady, now: Date.now, log: console.log });
  const macKeys = createMacKeys({ run: runMacTool, log: console.log });
  await macKeys.refresh();
  const panelAccepts = { isOpened: acceptanceOpens.isOpened, acceptedAt: panelAccept.acceptedAt, isMacSide: macSide.has, checkOf: macSide.checkOf, pageOf: storyPages.pageOf };

  const server = createRunnerServer({
    distDir,
    token: pairing.token,
    // Projects and their files are read on every poll, so registering one in config.json needs no restart.
    stateMessage: () => {
      const projects = loadProjects(configDir);
      const lastRun = actions.lastRun();
      // A sent sentence leaves no ran file in the project (the runner never writes there): the run log drops it.
      const prompts = projects.flatMap(({ product, repo, devs }) => devs.map((dev) => ({ product, dev, prompt: promptOfDev(repo, dev) })));
      const ready = prompts.filter(({ prompt }) => prompt === "at-prompt").map(({ product, dev }) => ({ product, dev }));
      // A sentence or a reply (#200039301) locked by text in its Dev's input box says so on the phone (#200039548).
      const typed = (action: NextAction) => prompts.some(({ product, dev, prompt }) => prompt === "typed" && product === action.product && dev === action.dev);
      // "PR해" of a push whose preview the Mac's browser opened through /open unlocks on the phone too (#200039579).
      const unrun = previewOpens
        .stamp(nextActions.read(projects))
        .filter((action) => !actions.hasRun(action.id))
        .map((action) => ((action.kind === "say" || action.kind === "answer") && typed(action) ? { ...action, inputNotEmpty: true as const } : action));
      // The PM session's permission advice goes on its stop (#200039300); a stop the phone answered is gone at once.
      // Its answer to a question is its pick (#200039396); once the phone picked, that answer is settled.
      const { stops, nextActions: pending } = withAdvice(answers.hide(readStops(projects, stateDir, isAlive, panelAccept.reportOf)), answers.settled(unrun));
      return { v: 1, runner: { commit }, state: { tracks: readTracks(projects, stages.cardOf, panelAccepts), nextActions: pending, stops, answeredAtMac: readAnsweredAtMac(projects, stateDir), atPrompt: ready, held: actions.held(), notListening: readNotListening(projects, Date.now()), macKeys: macKeys.installed(), ...(lastRun ? { lastRun } : {}) } };
    },
    setupStatus: () => ({ ...watch.status(), commit, update: updater?.status() ?? null }),
    rePair: () => watch.rePair(),
    setBranch: (branch) => {
      if (!saveBranch(configDir, branch)) return false;
      void checkNow();
      return true;
    },
    phoneUsedToken: () => pairing.markConfirmed(),
    runAction: actions.run,
    answerPermission: answers.answer,
    answerQuestion: answers.pick,
    openPreview: previewOpens.open,
    openAcceptance: acceptanceOpens.open,
    acceptStory: panelAccept.accept,
    rejectStory: panelReject.reject,
    bringForward: macKeys.bring,
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(listenPort, "127.0.0.1", resolve);
  });
  const boundPort = (server.address() as AddressInfo).port;

  // The R1's panel back to full screen after each load (#200039663), through Jelly's DevTools over the cable.
  const fullScreen = createFullScreenKeeper(createJellyBrowser({ run: adb, port: boundPort, fetchJson: fetchDevtoolsJson, evaluate: evaluateOverDevtools }));
  const watch = createAdbWatch({ run: adb, port: boundPort, pairing, keepFullScreen: fullScreen.tick, installR1App });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let updateTimer: ReturnType<typeof setTimeout> | undefined;
  let heldTimer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  // A chain of timeouts, not setInterval: a slow adb call never overlaps the next one.
  const loop = async () => {
    await watch.tick();
    if (!stopped) timer = setTimeout(loop, WATCH_INTERVAL_MS);
  };
  await loop();

  // Held sentences go out on their own, whether or not the phone is asking. A chain, so sends never overlap.
  const deliverLoop = async () => {
    await actions.deliverHeld().catch((error) => console.error(`❌ Could not send a held sentence: ${String(error)}`));
    if (!stopped) heldTimer = setTimeout(deliverLoop, heldIntervalMs);
  };
  heldTimer = setTimeout(deliverLoop, heldIntervalMs);

  // One update check at a time: a build can take longer than the interval, and a branch saved on the
  // setup page asks for a check right away.
  let checking = false;
  let checkAgain = false;
  async function checkNow(): Promise<void> {
    if (!updater || stopped) return;
    if (checking) return void (checkAgain = true);
    clearTimeout(updateTimer);
    checking = true;
    await updater.check().catch((error) => console.error(`❌ Update check failed: ${String(error)}`));
    checking = false;
    if (stopped) return;
    if (checkAgain) return (checkAgain = false), checkNow();
    updateTimer = setTimeout(checkNow, UPDATE_INTERVAL_MS);
  }
  void checkNow();

  // Written whether or not a phone polls: the PM session hears the Dev with the phone unplugged too.
  const pmEvents = createPmEventWatch({ readTraceDetail, readOpenPr, readPreview: readVersion, now: Date.now });
  let pmEventTimer: ReturnType<typeof setTimeout> | undefined;
  const pmEventLoop = async () => {
    await pmEvents.tick(loadProjects(configDir)).catch((error) => console.error(`❌ Writing the PM session's events failed: ${String(error)}`));
    if (!stopped) pmEventTimer = setTimeout(pmEventLoop, PM_EVENT_INTERVAL_MS);
  };
  void pmEventLoop();

  let macKeysTimer: ReturnType<typeof setTimeout> | undefined;
  const macKeysLoop = async () => {
    await macKeys.refresh();
    if (!stopped) macKeysTimer = setTimeout(macKeysLoop, MAC_KEYS_INTERVAL_MS);
  };
  macKeysTimer = setTimeout(macKeysLoop, MAC_KEYS_INTERVAL_MS);

  return {
    server,
    port: boundPort,
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(updateTimer);
      clearTimeout(heldTimer);
      clearTimeout(pmEventTimer);
      clearTimeout(macKeysTimer);
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
