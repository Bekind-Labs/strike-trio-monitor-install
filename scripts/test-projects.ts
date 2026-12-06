// Test files that start processes (bash commands, git fixtures, keytool) run apart from the rest (#200039772).
// Alone each case takes well under a second, but with every worker starting processes at once — and more so when two
// suites run on the same Mac — the process starts queue up and cases hit the 5 s timeout on files no PR touched.
// Which files these are is read from the files themselves, not from a list: a test file that imports
// node:child_process starts processes. A new one lands with them on its own.
// A folder that isn't there is skipped: the public install package leaves out r1-app and other test-only folders,
// and vite.config.ts runs this for every vite command, the app build included (#200039774).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const TEST_FILE = /\.test\.tsx?$/;

export function splitTests(root: string, dirs: string[]): { spawning: string[]; plain: string[] } {
  const files = dirs
    .filter((dir) => existsSync(join(root, dir)))
    .flatMap((dir) => readdirSync(join(root, dir), { recursive: true, encoding: "utf8" }).map((path) => `${dir}/${path}`))
    .filter((path) => TEST_FILE.test(path) && !path.split("/").includes("node_modules"))
    .sort();
  const starts = (path: string) => readFileSync(join(root, path), "utf8").includes("node:child_process");
  return { spawning: files.filter(starts), plain: files.filter((path) => !starts(path)) };
}

// How many spawning files run at once: at most 4, and never more than vitest's own default (cores - 1), so the
// 2-core CI runner keeps running them one at a time.
export function spawnWorkers(cores: number): number {
  return Math.max(1, Math.min(4, cores - 1));
}
