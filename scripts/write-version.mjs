// Writes the commit the build was made from into <dir>/version.txt (coding-standards "Deploy version marker").
// wait-preview.sh and approve-and-merge compare it with the pushed commit, so it must be the full SHA, plain text.
import { execFileSync } from "node:child_process";
import { writeFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const FULL_SHA = /^[0-9a-f]{40}$/;

export function writeVersion(dir, sha) {
  if (!FULL_SHA.test(sha)) throw new Error(`version.txt needs a full 40-character commit id, got "${sha}"`);
  writeFileSync(join(dir, "version.txt"), sha);
}

// Also the commit the runner's page is built with (vite.config.ts, #200039661), so the page and version.txt agree.
export function currentCommit() {
  // Netlify gives COMMIT_REF; a local build falls back to the checked-out commit.
  return process.env.COMMIT_REF || execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
}

const isMain = process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
if (isMain) {
  const dir = process.argv[2] ?? "dist";
  const sha = currentCommit();
  writeVersion(dir, sha);
  process.stdout.write(`version.txt → ${sha}\n`);
}
