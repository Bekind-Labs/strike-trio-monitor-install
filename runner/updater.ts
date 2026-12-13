// Keeps the runner on the branch set in config.json (#200039314). The runner calls check() about once a
// minute (start.ts):
//   - `git fetch origin <branch>`; nothing to do when the branch is on the commit already checked out;
//   - otherwise check out the new commit, run `npm ci` only when the lockfile changed, build the phone
//     app into dist.next and typecheck (the runner runs its TypeScript directly, so a type error would
//     only show up as a crash after the restart);
//   - success: dist.next becomes dist and the runner restarts itself — launchd (KeepAlive) starts it again;
//   - a Dev is stopped (#200039760): no build and no restart; the new commit is held, and status() says so, until a
//     check finds no Dev stopped. Asked again after the build, since a Dev can stop while it runs: then back to the
//     running commit, to be built again later;
//   - failure: back to the previous commit, dist untouched, and the failure is kept in update.json so the
//     setup page can say so and the same broken commit is not rebuilt every minute.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "./config.ts";

export type Run = (command: string, args: string[], env?: Record<string, string>) => Promise<{ ok: boolean; output: string }>;
export type UpdateFailure = { commit: string; branch: string; message: string };
// held: a new commit that waits to install until no Dev is stopped (#200039760).
export type UpdateStatus = { branch: string; failure: UpdateFailure | null; problem: string | null; held: string | null };
// waitingOnMe: whether a Dev is stopped now (#200039760); left out, none is.
export type Updater = { check(waitingOnMe?: () => boolean): Promise<void>; status(): UpdateStatus };

type Options = { runnerDir: string; configDir: string; run: Run; restart: () => void };
type Saved = { branch: string | null; failure: UpdateFailure | null };

const OUTPUT_LINES = 20;
const tail = (text: string) => text.trim().split("\n").slice(-OUTPUT_LINES).join("\n");
const short = (commit: string) => commit.slice(0, 7);

class StepFailed extends Error {}

export function createUpdater({ runnerDir, configDir, run, restart }: Options): Updater {
  const savedFile = join(configDir, "update.json");
  const lockMarker = join(runnerDir, "node_modules", ".strike-trio-lock-hash");
  let saved: Saved = load();
  let problem: string | null = null;
  let held: string | null = null;

  function load(): Saved {
    try {
      const { branch, failure } = JSON.parse(readFileSync(savedFile, "utf8")) as Partial<Saved>;
      return { branch: typeof branch === "string" ? branch : null, failure: failure ?? null };
    } catch {
      return { branch: null, failure: null };
    }
  }

  function save(next: Saved) {
    writeFileSync(savedFile, JSON.stringify(next, null, 2) + "\n");
    saved = next;
  }

  async function step(name: string, command: string, args: string[], env?: Record<string, string>): Promise<string> {
    const result = await run(command, args, env);
    if (!result.ok) throw new StepFailed(`${name} failed:\n${tail(result.output)}`);
    return result.output;
  }

  const lockHash = () => createHash("sha256").update(readFileSync(join(runnerDir, "package-lock.json"))).digest("hex");
  const installedHash = () => (existsSync(lockMarker) ? readFileSync(lockMarker, "utf8") : "");

  async function build(commit: string) {
    await step("Checkout", "git", ["checkout", "--quiet", "--detach", commit]);
    if (lockHash() !== installedHash()) {
      await step("npm ci", "npm", ["ci", "--no-audit", "--no-fund", "--loglevel=error"]);
      mkdirSync(join(runnerDir, "node_modules"), { recursive: true });
      writeFileSync(lockMarker, lockHash());
    }
    await step("Build", "npx", ["vite", "build", "--outDir", "dist.next", "--emptyOutDir"], { VITE_MONITOR_SOURCE: "runner" });
    await step("Version marker", "node", ["scripts/write-version.mjs", "dist.next"]);
    await step("Typecheck", "npm", ["run", "--silent", "typecheck"]);
  }

  function swapDist() {
    rmSync(join(runnerDir, "dist.prev"), { recursive: true, force: true });
    if (existsSync(join(runnerDir, "dist"))) renameSync(join(runnerDir, "dist"), join(runnerDir, "dist.prev"));
    renameSync(join(runnerDir, "dist.next"), join(runnerDir, "dist"));
  }

  async function rev(name: string) {
    return (await step(`Reading ${name}`, "git", ["rev-parse", name])).trim();
  }

  return {
    async check(waitingOnMe = () => false) {
      const { branch } = loadConfig(configDir);
      const fetched = await run("git", ["fetch", "--quiet", "origin", branch]);
      if (!fetched.ok) {
        problem = `Could not get branch "${branch}" from GitHub — still running the current build.\n${tail(fetched.output)}`;
        return;
      }
      problem = null;
      const target = await rev("FETCH_HEAD");
      const current = await rev("HEAD");
      held = null;
      if (target === current) {
        if (saved.branch !== branch || saved.failure) save({ branch, failure: null });
        return;
      }
      if (saved.failure?.commit === target) return;
      if (waitingOnMe()) return void (held = target);

      try {
        await build(target);
      } catch (error) {
        rmSync(join(runnerDir, "dist.next"), { recursive: true, force: true });
        await run("git", ["checkout", "--quiet", "--detach", current]);
        const message = error instanceof StepFailed ? error.message : String(error);
        save({ branch: saved.branch, failure: { commit: target, branch, message } });
        console.error(`❌ Update to ${short(target)} (${branch}) failed — still running ${short(current)}.\n${message}`);
        return;
      }
      if (waitingOnMe()) {
        rmSync(join(runnerDir, "dist.next"), { recursive: true, force: true });
        await run("git", ["checkout", "--quiet", "--detach", current]);
        held = target;
        console.log(`→ ${short(target)} (${branch}) is built, but a Dev is stopped — it installs when none is`);
        return;
      }
      swapDist();
      save({ branch, failure: null });
      console.log(`→ Updated to ${short(target)} (${branch}) — restarting`);
      restart();
    },
    status: () => ({ branch: saved.branch ?? loadConfig(configDir).branch, failure: saved.failure, problem, held }),
  };
}

// Runs a command in the runner's clone. Builds can take a while; anything past 10 minutes is a hang.
export function runIn(dir: string): Run {
  return (command, args, env) =>
    new Promise((resolve) => {
      execFile(
        command,
        args,
        { cwd: dir, env: { ...process.env, ...env }, timeout: 10 * 60_000, maxBuffer: 32 * 1024 * 1024 },
        (error, stdout, stderr) => resolve({ ok: !error, output: String(stdout) + String(stderr) }),
      );
    });
}
