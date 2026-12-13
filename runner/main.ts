// The monitor runner (#200039282). Runs from its own clone (~/Developer/strike-trio-monitor-runner), never
// from the project repo or a Dev worktree:
//   node runner/main.ts [--open-setup]
// Node 24 runs this TypeScript directly (type stripping) — no build step, no dependencies.
// runner/install.command registers it as a LaunchAgent (#200039314), which sets STRIKE_TRIO_MONITOR_MANAGED=1:
// only then does it follow the branch in config.json, because only then does launchd start it again after
// it exits to restart on a new build.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { adbAt, type RunAdb } from "./adb-watch.ts";
import { configDirOf } from "./config.ts";
import { createCiReader, createPrChecksReader } from "./github-ci.ts";
import { createRunsReader } from "./acceptance-runs.ts";
import { createChangesRequestedReader } from "./github-reviews.ts";
import { createOpenPrReader, createPrReader, readBotToken, remoteUrlOf } from "./github-pr.ts";
import { keepAwake } from "./keep-awake.ts";
import { stampStream } from "./log-time.ts";
import { startRunner } from "./start.ts";
import { createLastCommentFetcher, createLatestCommentFetcher, createStatusFetcher, createTypeFetcher, readApiKey } from "./tracker-boot.ts";
import { createUpdater, runIn } from "./updater.ts";

// launchd sends both streams to the runner log; every line gets the local time (#200039345).
stampStream(process.stdout);
stampStream(process.stderr);

const configDir = configDirOf();
const runnerDir = join(import.meta.dirname, "..");
const distDir = join(runnerDir, "dist");
const managed = process.env.STRIKE_TRIO_MONITOR_MANAGED === "1";
// The Tracker Boot key from Strike Trio onboarding. Read on each ask, so adding it later needs no restart.
const strikeTrioEnv = join(homedir(), ".strike-trio", ".env");
const tracker = { fetch, apiKey: () => readApiKey(strikeTrioEnv) };
const fetchStatus = createStatusFetcher(tracker);
// Whether a story is a Chore, which has no Delivered (#200039700).
const fetchType = createTypeFetcher(tracker);
// When the PM last commented on the story — preview feedback (#200039665).
const fetchLastComment = createLastCommentFetcher(tracker);
// The PM's latest comment, for REJECT? (#200039728).
const fetchLatestComment = createLatestCommentFetcher(tracker);
// The bot token pr.sh opens PRs with, from the same file and read the same way (#200039384).
const github = { fetch, token: () => readBotToken(strikeTrioEnv), remoteUrl: remoteUrlOf };
const readPr = createPrReader(github);
// The same ask with the PR's number, for the PM session's events file (#200039419).
const readOpenPr = createOpenPrReader(github);
// The open PR's CI, from its head commit's checks (#200039303).
const readCi = createCiReader(github);
// The same checks judged for the PM session's "opened PR" line (#200040063).
const readPrChecks = createPrChecksReader(github);
// When the PM last declined the open PR — code review feedback (#200039665).
const readChangesRequested = createChangesRequestedReader(github);
// An APK project's acceptance build: the merge commit's acceptance.yml runs (#200040239).
const readRuns = createRunsReader(github);

// Looked up on every call, so installing adb while the runner runs needs no restart.
const ADB_PLACES = ["/opt/homebrew/bin/adb", "/usr/local/bin/adb"];
// STRIKE_TRIO_MONITOR_ADB lets a Dev try a second runner without it touching the real phone.
const adbPath = () => process.env.STRIKE_TRIO_MONITOR_ADB ?? ADB_PLACES.find((place) => existsSync(place)) ?? "adb";
const adb: RunAdb = (args, options) => adbAt(adbPath())(args, options);

let stop = async () => process.exit(0);
// Exiting is the restart: launchd (KeepAlive) starts the runner again, now on the new build.
const updater = managed ? createUpdater({ runnerDir, configDir, run: runIn(runnerDir), restart: () => void stop() }) : undefined;

try {
  const runner = await startRunner({ configDir, distDir, adb, updater, fetchStatus, fetchType, readPr, readCi, fetchLastComment, fetchLatestComment, readChangesRequested, readOpenPr, readPrChecks, readRuns });
  const setupUrl = `http://localhost:${runner.port}/setup`;
  console.log(`Strike Trio Monitor runner on 127.0.0.1:${runner.port} (settings: ${configDir})`);
  console.log(`Setup: ${setupUrl}`);
  console.log(managed ? `Following branch "${updater?.status().branch}"` : "Updates are off — started by hand");
  if (process.argv.includes("--open-setup")) execFile("open", [setupUrl]);
  const letMacSleep = keepAwake(process.pid);

  stop = async () => {
    letMacSleep();
    await runner.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
} catch (error) {
  const code = (error as NodeJS.ErrnoException).code;
  console.error(
    code === "EADDRINUSE"
      ? "❌ The runner's port is already in use — is another runner still running? Close it and run install.command again."
      : `❌ The runner could not start: ${String(error)}`,
  );
  process.exit(1);
}
