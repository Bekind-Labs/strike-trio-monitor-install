// ready-<dev>.command가 무엇이든 건드리기 전에 부른다 — 이 Dev의 워크트리를 리셋할지, 그대로 둘지, 멈출지 (#290, #200039651, #200039678).
//   node ready-guard.mjs <repo_dir> <dev> <story> <worktree>
//   exit 0 = 리셋(새 스토리) · 3 = 끝난 스토리라 멈춤 · 4 = 그대로 두고 이어서 열기 · 5 = 확실하지 않아 멈춤
// ready는 exit 0일 때만 리셋한다 — 이 스크립트가 죽거나(1) node가 없어도(127) 워크트리를 지우지 않는다.
// 사람에게 보이는 문장은 전부 이 파일의 MESSAGES에 있다(스킬이 커맨드를 그대로 복사해 가도 한 곳에 남게).
import { realpathSync, existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { recordReadyStop, workNotOnMainDetail } from './ready-stopped.mjs'

export const EXIT = { reset: 0, block: 3, keep: 4, unsure: 5 }

// 판단 전체. status·openPr가 null이면 "모름", facts가 null이면 git을 읽지 못한 것.
// reason(#200039728): Rejected 스토리에 이유가 달렸는지 — true·false, 읽지 못했으면 null. Rejected일 때만 본다.
export function decideReady({ status, openPr, worktreeExists, recordedStory, story, facts, reason }) {
  if (status === 'Finished') return openPr === true ? { action: 'keep', reason: 'open-pr' } : { action: 'block', reason: openPr === null ? 'pr-unknown' : 'finished' }
  if (status === 'Delivered' || status === 'Accepted') return { action: 'block', reason: 'finished' }
  if (status === 'Rejected') {
    // 이유 먼저(#200039728): merge보다 새 코멘트가 있어야 다시 시작한다. 모르면 멈춘다.
    if (reason !== true) return { action: 'block', reason: reason === false ? 'no-reason' : 'reason-unknown' }
    return { action: 'reset', reason: 'rejected' }  // 작업은 이미 main에 머지됐다
  }
  if (!worktreeExists) return { action: 'reset', reason: 'new-worktree' }
  if (story && recordedStory === story) return { action: 'keep', reason: 'same-story' }
  if (!facts) return { action: 'unsure', reason: 'git-unreadable' }
  if (facts.changed.length || facts.pending.length) return { action: 'unsure', reason: 'leftover-work' }
  return { action: 'reset', reason: 'new-story' }
}

// 리셋하면 사라지거나 갇히는 것: 커밋되지 않은 변경, 그리고 main에도 다른 origin 브랜치에도 없는 커밋.
// 자기 브랜치(origin/dev-<dev>)에만 있는 커밋은 센다 — 리셋하면 다음 push가 force 없이는 안 된다.
// squash 머지(approve-and-merge)는 커밋을 main의 조상으로 남기지 않으므로, HEAD를 main에 합쳐도
// main의 트리가 그대로면 그 작업은 이미 main에 있다고 본다. 머지 뒤 main이 같은 줄을 또 고쳐 트리가 달라졌으면,
// HEAD 작업 전체의 patch id가 main의 어떤 커밋과 같은지로 본다(#200039706).
export function worktreeFacts(worktree, dev) {
  const git = (...args) => {
    const r = spawnSync('git', ['-C', worktree, ...args], { encoding: 'utf8' })
    return r.status === 0 ? r.stdout : null
  }
  const status = git('status', '--porcelain', '--untracked-files=all')
  if (status === null) return null
  const changed = lines(status)

  const mainTree = git('rev-parse', 'origin/main^{tree}')
  const merged = git('merge-tree', '--write-tree', 'origin/main', 'HEAD')
  if (mainTree !== null && merged !== null && lines(merged)[0] === mainTree.trim()) return { changed, pending: [] }
  if (squashedIntoMain(worktree, git)) return { changed, pending: [] }

  const refs = git('for-each-ref', '--format=%(refname)', 'refs/remotes/origin')
  if (refs === null) return null
  const elsewhere = lines(refs).filter((ref) => ref !== `refs/remotes/origin/dev-${dev}` && ref !== 'refs/remotes/origin/HEAD')
  const pending = git('log', '--format=%h %s', 'HEAD', '--not', ...elsewhere, '--')
  if (pending === null) return null
  return { changed, pending: lines(pending) }
}

const lines = (text) => text.split('\n').filter((line) => line.length > 0)

// merge-base..HEAD를 합친 diff가 merge-base..origin/main의 어느 커밋과 patch id가 같으면 그 작업은 squash 머지된 것이다.
// 읽지 못하면 false — 모르면 지우지 않는다.
function squashedIntoMain(worktree, git) {
  const base = git('merge-base', 'origin/main', 'HEAD')?.trim()
  if (!base) return false
  const patchIds = (text) => {
    if (!text) return []
    const r = spawnSync('git', ['-C', worktree, 'patch-id', '--stable'], { encoding: 'utf8', input: text })
    return r.status === 0 ? lines(r.stdout).map((line) => line.split(' ')[0]) : []
  }
  const [work] = patchIds(git('diff', '--no-color', '--no-ext-diff', base, 'HEAD'))
  if (!work) return false
  return patchIds(git('log', '-p', '--no-color', '--no-ext-diff', '--format=commit %H', `${base}..origin/main`)).includes(work)
}

// 멈출 때 실행기·PM 세션에 남길 이유(#200039707, ready-stopped.mjs). 멈추지 않으면 null.
const STOP_REASON = { 'no-reason': 'no-reject-reason', 'reason-unknown': 'no-reject-reason', 'git-unreadable': 'git-unreadable', 'leftover-work': 'work-not-on-main' }
export function readyStopOf({ action, reason }, facts) {
  if (action !== 'block' && action !== 'unsure') return null
  const stop = STOP_REASON[reason] ?? 'finished'
  return stop === 'work-not-on-main' ? { reason: stop, detail: workNotOnMainDetail(facts) } : { reason: stop }
}

const SHOWN = 5
const list = (items) => [...items.slice(0, SHOWN).map((item) => `     ${item}`), ...(items.length > SHOWN ? [`     … 그리고 ${items.length - SHOWN}개 더`] : [])]

// Rejected인데 이유가 없어 멈출 때(#200039728) — 끝난 스토리가 아니므로 문장이 다르다.
const NO_REASON = {
  'no-reason': (story) => `⚠️ #${story}는 Rejected인데 merge 뒤에 단 코멘트가 없습니다 — ready를 멈췄습니다.`,
  'reason-unknown': (story) => `⚠️ #${story}는 Rejected인데 이유 코멘트가 달렸는지 확인하지 못했습니다(Tracker Boot 또는 git) — ready를 멈췄습니다.`,
}

export const MESSAGES = {
  block: ({ dev, story, reason }) => NO_REASON[reason] ? [
    NO_REASON[reason](story),
    `   ${dev} 세션과 폴더는 그대로입니다.`,
    `   다음: PM 세션에 Reject 이유를 말하세요 — PM 세션이 스토리에 코멘트를 단 뒤 ready를 다시 실행하면 시작합니다. (아무 키나 누르면 창이 닫힙니다)`,
  ] : [
    `⚠️ #${story}는 이미 끝난 스토리입니다 — ready를 멈췄습니다. ${dev} 세션과 폴더는 그대로입니다.`,
    ...(reason === 'pr-unknown' ? [`   dev-${dev}에 열린 PR이 있는지 확인하지 못했습니다(gh). 리뷰를 반영하려던 거면 gh 로그인을 확인한 뒤 다시 실행하세요.`] : []),
    `   다음: 이 스토리를 Accept하거나 새 스토리를 배정한 뒤 ready를 다시 실행하세요. (아무 키나 누르면 창이 닫힙니다)`,
  ],
  keep: ({ dev, story, reason }) => [
    reason === 'open-pr'
      ? `▶️ #${story} 이어서 — dev-${dev}에 열린 PR이 있어 ${dev} 폴더를 그대로 두고 엽니다(리셋하지 않음).`
      : `▶️ #${story} 이어서 — 이 스토리를 하던 ${dev} 폴더를 그대로 두고 엽니다(리셋하지 않음).`,
  ],
  unsure: ({ dev, story, facts, reason }) => [
    `⚠️ #${story} 스토리를 시작하려는데 ${dev} 폴더에 아직 main에 없는 작업이 있어 리셋하지 않고 멈췄습니다. 폴더는 그대로입니다.`,
    ...(reason === 'git-unreadable'
      ? ['   폴더의 git 상태를 읽지 못했습니다.']
      : [
          ...(facts.changed.length ? [`   커밋되지 않은 변경 ${facts.changed.length}개:`, ...list(facts.changed)] : []),
          ...(facts.pending.length ? [`   main에 없는 커밋 ${facts.pending.length}개:`, ...list(facts.pending)] : []),
        ]),
    `   다음: 이 창의 내용을 PM 세션에 붙여 넣으세요 — 이 작업이 #${story} 것인지 이전 스토리 것인지 PM 세션이 정리합니다. (아무 키나 누르면 창이 닫힙니다)`,
  ],
}

// ready가 Dev를 띄우기 직전에 남기는 기록(.strike-trio/started/<dev>.json) — 다음 ready가 "같은 스토리를 다시 여는지" 본다.
export function readRecordedStory(repoDir, dev) {
  try { return String(JSON.parse(readFileSync(join(repoDir, '.strike-trio', 'started', `${dev}.json`), 'utf8')).story ?? '') } catch { return '' }
}

export function buildStatusQuery(storyId) { return `query { story(storyId: "${storyId}") { id status } }` }
export function parseStatus(json) {
  const story = json?.data?.story
  if (!story || typeof story !== 'object') return null
  return typeof story.status === 'string' ? story.status : null
}

// 이유가 달렸는지(#200039728): 마지막 코멘트가 merge보다 새것. main에 merge가 없으면(0) 코멘트가 하나라도 있으면 된다.
// 어느 쪽이든 읽지 못했으면(null) 모른다.
export function reasonOnStory({ lastCommentAt, mergedAt }) {
  if (lastCommentAt === null || mergedAt === null) return null
  return lastCommentAt > 0 && lastCommentAt > mergedAt
}

export function buildCommentsQuery(storyId) { return `query { story(storyId: "${storyId}") { id comments { createdAt } } }` }
// 마지막 코멘트 시각(ms). 코멘트가 없으면 0, 읽지 못하면 null — 시각 하나라도 못 읽으면 전체를 모른다고 본다.
export function parseLastCommentAt(json) {
  const comments = json?.data?.story?.comments
  if (!Array.isArray(comments)) return null
  const times = comments.map((c) => (typeof c?.createdAt === 'number' ? c.createdAt : Date.parse(c?.createdAt)))
  if (!times.every(Number.isFinite)) return null
  return times.length ? Math.max(...times) : 0
}

// 스토리의 squash 커밋이 origin/main에 들어온 시각(ms) — 제목이 "(#<story>)"로 끝난다(pr-title.mjs).
// main에 없으면 0, git을 읽지 못하면 null.
export function mergedAtOf(repoDir, story) {
  const tag = `(#${story})`
  const r = spawnSync('git', ['-C', repoDir, 'log', '--format=%ct %s', '--fixed-strings', `--grep=${tag}`, 'origin/main', '--'], { encoding: 'utf8' })
  if (r.status !== 0) return null
  const line = lines(r.stdout).find((entry) => entry.endsWith(tag))
  return line ? Number(line.slice(0, line.indexOf(' '))) * 1000 : 0
}

const GRAPHQL_URL = process.env.TRACKER_BOOT_GRAPHQL_URL || 'https://trackerboot.com/graphql'
function readEnvKey(envFile, key) {
  if (!envFile || !existsSync(envFile)) return ''
  const line = readFileSync(envFile, 'utf8').split('\n').find((l) => l.startsWith(`${key}=`))
  return line ? line.slice(key.length + 1).trim() : ''
}
async function askTracker(query, apiKey, parse) {
  if (!apiKey) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const res = await fetch(GRAPHQL_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey },
      body: JSON.stringify({ query }),
      signal: controller.signal,
    })
    if (!res.ok) return null
    return parse(await res.json())
  } catch { return null } finally { clearTimeout(timer) }
}

const fetchStatus = (storyId, apiKey) => (storyId ? askTracker(buildStatusQuery(storyId), apiKey, parseStatus) : Promise.resolve(null))
const fetchLastCommentAt = (storyId, apiKey) => askTracker(buildCommentsQuery(storyId), apiKey, parseLastCommentAt)

// 열린 PR 조회(읽기만). gh가 없거나 실패하면 null(모름).
function hasOpenPr(repoDir, dev) {
  const r = spawnSync('gh', ['pr', 'list', '--head', `dev-${dev}`, '--state', 'open', '--json', 'number', '--jq', 'length'], { cwd: repoDir, encoding: 'utf8', timeout: 15000 })
  if (r.status !== 0) return null
  const count = Number.parseInt(r.stdout.trim(), 10)
  return Number.isNaN(count) ? null : count > 0
}

const isMain = process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])
if (isMain) {
  const [, , repoDir = '', dev = '', story = '', worktree = ''] = process.argv
  // 프로젝트 .env에 없으면 전역 ~/.strike-trio/.env로 fallback (전역 토큰 1회 배선 지원)
  const apiKey = readEnvKey(join(repoDir, '.env'), 'TRACKER_BOOT_API_KEY')
    || readEnvKey(`${homedir()}/.strike-trio/.env`, 'TRACKER_BOOT_API_KEY')
  const status = await fetchStatus(story, apiKey)
  const worktreeExists = existsSync(worktree)
  const facts = worktreeExists ? worktreeFacts(worktree, dev) : null
  const decision = decideReady({
    status,
    openPr: status === 'Finished' ? hasOpenPr(repoDir, dev) : null,
    worktreeExists,
    recordedStory: readRecordedStory(repoDir, dev),
    story,
    facts,
    // Rejected일 때만 묻는다 — 다른 상태의 판단은 그대로.
    reason: status === 'Rejected' ? reasonOnStory({ lastCommentAt: await fetchLastCommentAt(story, apiKey), mergedAt: mergedAtOf(repoDir, story) }) : undefined,
  })
  const message = MESSAGES[decision.action]
  if (message) process.stderr.write(`${message({ dev, story, reason: decision.reason, facts }).join('\n')}\n`)
  const stop = readyStopOf(decision, facts)
  if (stop) {
    try { recordReadyStop({ repo: repoDir, dev, story, ...stop }) } catch (error) { process.stderr.write(`⚠️ 멈춘 이유를 패널에 남기지 못했습니다: ${error.message}\n`) }
  }
  process.exit(EXIT[decision.action])
}
