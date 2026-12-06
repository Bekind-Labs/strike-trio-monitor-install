// Terminal asks before closing a window that runs tmux — a Dev session (#200039755). This is the skill's phone-panel
// step done by install.sh: Terminal → Settings → Profiles → Shell → "Ask before closing", take tmux out of the list of
// processes that close without asking. The list is the default profile's noWarnProcesses; a profile never changed
// there has no key and Terminal uses its built-in list.
//
// It reads Terminal's settings through an exported copy (`defaults export`), changes only that list with plutil,
// and imports the copy back only when tmux was in it. A profile it cannot find is left alone with a line saying
// how to do it by hand.
//
//   node runner/terminal-close-ask.ts   → one line; exit 0 always (the install goes on)
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type Run = (command: string, args: string[]) => { ok: boolean; out: string };
export type CloseAsk = { result: "set" | "already" | "manual"; profile: string };

export const TERMINAL_BUILT_IN_NO_WARN = ["screen", "tmux", "less", "more", "view", "mandoc", "tail", "log", "top", "htop"];
const FALLBACK_PROFILE = "Basic";

function processNames(json: string): string[] | null {
  try {
    const list: unknown = JSON.parse(json);
    if (!Array.isArray(list)) return null;
    return list.map((item: { ProcessName?: unknown }) => item?.ProcessName).filter((name): name is string => typeof name === "string");
  } catch {
    return null;
  }
}

export function setCloseAsk(domain: string, file: string, run: Run): CloseAsk {
  if (!run("defaults", ["export", domain, file]).ok) return { result: "manual", profile: FALLBACK_PROFILE };
  const named = run("plutil", ["-extract", "Default Window Settings", "raw", "-o", "-", file]);
  const profile = (named.ok && named.out.trim()) || FALLBACK_PROFILE;
  const keyPath = `Window Settings.${profile}`;
  if (!run("plutil", ["-extract", keyPath, "xml1", "-o", "-", file]).ok) return { result: "manual", profile };

  // plutil will not write json out of Terminal's file (it holds data: fonts, colours), so the list goes to its own
  // file as xml first. No list there means the built-in one; a list that cannot be read is not guessed at.
  const listFile = `${file}.no-warn.plist`;
  let names = TERMINAL_BUILT_IN_NO_WARN;
  if (run("plutil", ["-extract", `${keyPath}.noWarnProcesses`, "xml1", "-o", listFile, file]).ok) {
    const saved = run("plutil", ["-convert", "json", "-o", "-", listFile]);
    const read = saved.ok ? processNames(saved.out) : null;
    if (!read) return { result: "manual", profile };
    names = read;
  }
  if (!names.includes("tmux")) return { result: "already", profile };

  const kept = JSON.stringify(names.filter((name) => name !== "tmux").map((ProcessName) => ({ ProcessName })));
  if (!run("plutil", ["-replace", `${keyPath}.noWarnProcesses`, "-json", kept, file]).ok) return { result: "manual", profile };
  if (!run("defaults", ["import", domain, file]).ok) return { result: "manual", profile };
  return { result: "set", profile };
}

export function closeAskLine({ result, profile }: CloseAsk): string {
  if (result === "set") return `✅ Terminal now asks before closing a Dev window (profile "${profile}") — new windows use it.`;
  if (result === "already") return `✅ Terminal already asks before closing a Dev window (profile "${profile}").`;
  return `⚠️ Could not set Terminal's "Ask before closing" — do it by hand: Terminal → Settings → Profiles → "${profile}" → Shell → Ask before closing, and remove tmux from the list.`;
}

const runCommand: Run = (command, args) => {
  try {
    return { ok: true, out: execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
  } catch (error) {
    return { ok: false, out: String(error) };
  }
};

if (import.meta.main) {
  const dir = mkdtempSync(join(tmpdir(), "terminal-close-ask-"));
  try {
    const domain = process.env.STRIKE_TRIO_TERMINAL_DOMAIN ?? "com.apple.Terminal";
    console.log(closeAskLine(setCloseAsk(domain, join(dir, "terminal.plist"), runCommand)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
