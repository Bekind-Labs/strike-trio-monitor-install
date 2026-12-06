// Puts the project the installer was run for on the panel (#200039754): install.command passes the project
// folder (STRIKE_TRIO_MONITOR_PROJECT) and this reads it the way the Strike Trio skill writes it.
// Skill 2.0: strike-trio.json at the repo root names product, and devs as an object keyed by Dev name. 1.x: CLAUDE.md line 1 "# <product>" and
// `dev-<name>` in the Dev team table. A 1.x strike-trio.json holds only addresses, so CLAUDE.md fills the rest.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { addProject, isDevName, type Project } from "./config.ts";

export type Registration = { result: "added" | "already"; product: string } | { result: "not-a-project" };

type Found = { product?: string; devs?: string[] };

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

function fromStrikeTrioJson(folder: string): Found {
  try {
    const file: unknown = JSON.parse(readText(resolve(folder, "strike-trio.json")) ?? "");
    if (!file || typeof file !== "object" || Array.isArray(file)) return {};
    const { product, devs } = file as Record<string, unknown>;
    // Dev names are the keys of the devs object (#200039763) — the shape runner/config.ts readRepoAddresses reads.
    const names = devs && typeof devs === "object" && !Array.isArray(devs) ? Object.keys(devs) : [];
    return {
      ...(typeof product === "string" && product.trim() ? { product: product.trim() } : {}),
      ...(names.length > 0 ? { devs: names } : {}),
    };
  } catch {
    return {};
  }
}

// A table row naming a Dev's system name: | Echo | `dev-echo` | … (the keyword rows read `dev-echo 시작`).
const DEV_CELL = /\|\s*`dev-([^`\s]+)`\s*\|/;

function fromClaudeMd(folder: string): Found {
  const text = readText(resolve(folder, "CLAUDE.md"));
  if (text === null) return {};
  const lines = text.split(/\r?\n/);
  const heading = /^#\s+(.+)$/.exec(lines[0] ?? "");
  const devs = [...new Set(lines.filter((line) => line.trimStart().startsWith("|")).map((line) => DEV_CELL.exec(line)?.[1]).filter((dev) => dev !== undefined))];
  return { ...(heading ? { product: heading[1].trim() } : {}), ...(devs.length > 0 ? { devs } : {}) };
}

export function readProjectFolder(folder: string): Project | null {
  const repo = resolve(folder);
  const json = fromStrikeTrioJson(repo);
  const md = json.product && json.devs ? {} : fromClaudeMd(repo);
  const product = json.product ?? md.product;
  const devs = json.devs ?? md.devs;
  if (!product || !devs || devs.length === 0 || !devs.every(isDevName)) return null;
  return { product, repo, devs };
}

export function registerProjectFolder(configDir: string, folder: string): Registration {
  const project = readProjectFolder(folder);
  return project ? addProject(configDir, project) : { result: "not-a-project" };
}

// Which installer ran, for the "add a project later" hint (#200039763): the public install file (runner/install.sh)
// hands its package to install.command and to this script as STRIKE_TRIO_MONITOR_SOURCE; a hand run of
// install.command does not.
export type Installer = "install-file" | "install-command";

export function installedWith(env: Record<string, string | undefined>): Installer {
  return env.STRIKE_TRIO_MONITOR_SOURCE ? "install-file" : "install-command";
}

// The install-file hint ends on the command itself, with no period to be copied along with it.
const ADD_LATER: Record<Installer, string> = {
  "install-file": "to add a project later, run the same install line again with the project folder: curl -fsSL https://raw.githubusercontent.com/Bekind-Labs/strike-trio-monitor-install/main/install.sh | bash -s -- <project folder>",
  "install-command": "to add a project later, run this installer again with STRIKE_TRIO_MONITOR_PROJECT=<project folder>.",
};

export function registrationLine(registration: Registration, folder: string, installer: Installer): string {
  if (registration.result === "added") return `✅ ${registration.product} is on the panel (${folder}).`;
  if (registration.result === "already") return `✅ ${registration.product} was already on the panel (${folder}).`;
  return `⚠️ No Strike Trio project found in ${folder} (no strike-trio.json or Strike Trio CLAUDE.md) — the runner is installed; ${ADD_LATER[installer]}`;
}

// install.command: node runner/register-project.ts <config dir> <project folder>. Always exits 0 — a folder that
// is not a project must not stop the install.
if (import.meta.main) {
  const [configDir, folder] = process.argv.slice(2);
  console.log(registrationLine(registerProjectFolder(configDir, folder), resolve(folder), installedWith(process.env)));
}
