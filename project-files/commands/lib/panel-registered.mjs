// Is this project on the panel? Read from the runner's own list, not from CLAUDE.md (#200040236).
//
//   node commands/lib/panel-registered.mjs [project folder, default: the current folder]
//     prints one line — on, off or none — and always exits 0
//
// on:   config.json's projects has an entry for this project, without "off": true
// off:  its entry has "off": true (TAKE OFF on the setup page, #200040235)
// none: no entry, no config.json, or one that cannot be read
//
// config.json is in the runner's config dir: STRIKE_TRIO_MONITOR_CONFIG_DIR, else ~/.config/strike-trio-monitor
// (configDirOf in runner/config.ts). An entry's repo is the project's main folder; from a Dev worktree this compares
// the main folder (the worktree's git common dir), and both sides by real path. Nothing from config.json is printed
// but the one word — it also holds the panel's token. Plain Node, built-ins only: the skill carries it byte for byte.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

function configFile(env) {
  return path.join(env.STRIKE_TRIO_MONITOR_CONFIG_DIR ?? path.join(homedir(), '.config', 'strike-trio-monitor'), 'config.json')
}

const real = (folder) => {
  try {
    return realpathSync(folder)
  } catch {
    return path.resolve(folder)
  }
}

// The project's main folder, also from a Dev worktree (the folder holding the shared .git) — as track-story.mjs finds it.
function mainFolder(folder) {
  const r = spawnSync('git', ['-C', folder, 'rev-parse', '--path-format=absolute', '--git-common-dir'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const common = r.status === 0 ? r.stdout.trim() : ''
  return real(common && path.basename(common) === '.git' ? path.dirname(common) : folder)
}

export function panelRegistration(folder = process.cwd(), env = process.env) {
  let projects
  try {
    projects = JSON.parse(readFileSync(configFile(env), 'utf8'))?.projects
  } catch {
    return 'none'
  }
  if (!Array.isArray(projects) || !existsSync(folder)) return 'none'
  const project = mainFolder(folder)
  const found = projects.find((entry) => typeof entry?.repo === 'string' && real(entry.repo) === project)
  if (!found) return 'none'
  return found.off === true ? 'off' : 'on'
}

const self = realpathSync(fileURLToPath(import.meta.url))
if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === self) {
  let word = 'none'
  try {
    word = panelRegistration(process.argv[2] ?? process.cwd())
  } catch {
    // none: a project the helper cannot place is not on the panel.
  }
  process.stdout.write(`${word}\n`)
  process.exit(0)
}
