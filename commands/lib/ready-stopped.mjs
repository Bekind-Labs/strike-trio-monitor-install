// ready가 Dev를 띄우기 전에 멈추면 그 이유를 남긴다(#200039707) — 실행기가 읽어 카드에 "Ready stopped"를 띄우고,
// PM 세션은 이벤트 로그 한 줄로 듣는다(붙여 넣기 없이). 다음 ready가 같은 Dev의 기록을 지운다.
//   node ready-stopped.mjs stop <repo_dir> <dev> <story> <reason> [detail]
//   node ready-stopped.mjs clear <repo_dir> <dev>
// 기록: <repo>/.strike-trio/ready-stopped/<dev>.json {version, dev, story, reason, detail?, at}
// 가드(ready-guard.mjs)는 자기가 멈출 때 recordReadyStop을 직접 부른다 — 무엇을 찾았는지(커밋 수) 아는 곳이 거기다.
// Node 내장 모듈만 — 옆 파일들처럼 Strike Trio가 함께 복사해 간다.
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { appendEvents } from './pm-events-file.mjs'

// 패널과 PM 이벤트 줄에 쓰는 말(영어 UI). 카드 아래 절반은 "ready stopped — <말> · ask the PM session".
export const READY_STOP_WORDS = {
  finished: 'story already finished',
  'no-reject-reason': 'no Reject reason on the story',
  'work-not-on-main': 'work not on main',
  'git-unreadable': "folder's git unreadable",
  'docs-not-saved': 'PM documents not saved',
  'old-session-open': 'old session not closed',
  'npm-ci-failed': 'npm ci failed',
}

const fileOf = (repo, dev) => join(repo, '.strike-trio', 'ready-stopped', `${dev}.json`)

export function recordReadyStop({ repo, dev, story, reason, detail, at = Date.now() }) {
  const words = READY_STOP_WORDS[reason]
  if (!words) throw new Error(`ready-stopped: no words for reason "${reason}"`)
  const file = fileOf(repo, dev)
  mkdirSync(join(repo, '.strike-trio', 'ready-stopped'), { recursive: true })
  const record = { version: 1, dev, story: String(story), reason, ...(detail ? { detail } : {}), at: new Date(at).toISOString() }
  writeFileSync(file, `${JSON.stringify(record)}\n`)
  appendEvents(repo, [{ key: `ready-stopped:${dev}:${story}:${at}`, text: `${dev}'s ready stopped on #${story}: ${words}${detail ? ` (${detail})` : ''}` }], at)
}

export function clearReadyStop(repo, dev) {
  rmSync(fileOf(repo, dev), { force: true })
}

// null when there is no record, or one that cannot be read.
export function readReadyStop(repo, dev) {
  try {
    const record = JSON.parse(readFileSync(fileOf(repo, dev), 'utf8'))
    const story = Number(record.story)
    const at = Date.parse(record.at)
    if (!Number.isSafeInteger(story) || story <= 0 || !READY_STOP_WORDS[record.reason] || Number.isNaN(at)) return null
    return { story, reason: record.reason, ...(typeof record.detail === 'string' ? { detail: record.detail } : {}), at }
  } catch {
    return null
  }
}

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`
// 가드가 찾은 것(worktreeFacts)을 줄 끝 괄호에 — "3 commits", "1 change, 1 commit". 못 읽었으면 없음.
export function workNotOnMainDetail(facts) {
  if (!facts) return undefined
  const parts = [...(facts.changed.length ? [count(facts.changed.length, 'change')] : []), ...(facts.pending.length ? [count(facts.pending.length, 'commit')] : [])]
  return parts.length ? parts.join(', ') : undefined
}

const isMain = process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])
if (isMain) {
  const [, , verb, repo = '', dev = '', story = '', reason = '', detail] = process.argv
  try {
    if (verb === 'stop') recordReadyStop({ repo, dev, story, reason, detail })
    else if (verb === 'clear') clearReadyStop(repo, dev)
    else throw new Error(`ready-stopped: unknown verb "${verb}"`)
  } catch (error) {
    // 기록은 부가 기능이다 — 실패해도 ready의 멈춤·진행은 그대로. 이유만 남긴다.
    process.stderr.write(`⚠️ ${error.message}\n`)
    process.exit(1)
  }
}
