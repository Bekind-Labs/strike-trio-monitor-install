// The project files the install package carries for the skill (#200039757). The skill's 「모니터 연결」 step copies
// them into a project from the package — not from copies of its own — so a project always gets what the runner of
// that monitor version expects. Running the step again brings a project's files up to date.
//
// Only the panel's own files. The Dev state hooks and the listener (session-state.sh, asked-stop.mjs, …) are skill
// core, used by projects without a panel too: the skill installs them, and MIN_SKILL_VERSION says which skill's.
//
//   node commands/lib/project-files.mjs <repo> <commit> <package dir>
//     writes <package dir>/project-files/<file> from that commit (bytes and executable bit) and
//     <package dir>/project-files/manifest.json, then prints each written path, relative to <package dir>
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const PROJECT_FILES = ["commands/lib/permission-wait.mjs", "commands/lib/panel-registered.mjs", "commands/lib/tmux-dev.sh", "commands/lib/tmux-dev.conf"];
export const PACKAGE_DIR = "project-files";
export const MANIFEST = `${PACKAGE_DIR}/manifest.json`;
// The skill version whose core files (session-state.sh runs permission-wait.mjs; ready sources tmux-dev.sh) match.
export const MIN_SKILL_VERSION = "2.0.0";
const EXECUTABLE = "100755";

// modeOf(file): the file's git mode in the commit, or null when the commit has no such file.
export function projectManifest(commit, modeOf) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`the monitor version must be a 40-character commit id, not ${commit}`);
  const files = PROJECT_FILES.map((to) => {
    const mode = modeOf(to);
    if (mode === null) throw new Error(`${to} is not in ${commit}`);
    return { path: `${PACKAGE_DIR}/${to}`, to, executable: mode === EXECUTABLE };
  });
  return { version: 1, monitor: commit, minSkillVersion: MIN_SKILL_VERSION, files };
}

function writePackageFiles(repo, commit, out) {
  const git = (args, encoding) => execFileSync("git", ["-C", repo, ...args], { encoding, maxBuffer: 64 * 1024 * 1024 });
  const modeOf = (file) => git(["ls-tree", commit, "--", file], "utf8").split(" ")[0] || null;
  const manifest = projectManifest(commit, modeOf);
  for (const file of manifest.files) {
    const target = join(out, file.path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, git(["show", `${commit}:${file.to}`], "buffer"));
    chmodSync(target, file.executable ? 0o755 : 0o644);
  }
  writeFileSync(join(out, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
  return [...manifest.files.map((file) => file.path), MANIFEST];
}

if (import.meta.main) {
  const [repo, commit, out] = process.argv.slice(2);
  if (!repo || !commit || !out) {
    console.error("usage: node commands/lib/project-files.mjs <repo> <commit> <package dir>");
    process.exit(2);
  }
  for (const path of writePackageFiles(repo, commit, out)) console.log(path);
}
