// Acceptance check for APK projects (#200040202): there is no web /version.txt to poll, so the
// approve-and-merge command confirms acceptance by the `acceptance.yml` workflow run of the merge commit.
// Judge the run, not the release — the workflow moves the tag and deletes assets before uploading,
// so the release page can look ready mid-upload.
// Usage: node acceptance-run.mjs <ACCEPTANCE_URL (GitHub release page)> <merge commit sha>
// Exit 0 only when that run completed with success; anything else leaves the window open.
import { execFileSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const WORKFLOW = 'acceptance.yml'
const WAIT_FOR_RUN = { pollMs: 15_000, timeoutMs: 10 * 60_000, sleep }

export function repoFromReleaseUrl(url) {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases(\/|$)/.exec(url)
  return match ? `${match[1]}/${match[2]}` : null
}

// gh lists runs newest first, so the first run of this commit is the one that decides (a re-run wins).
export function judgeAcceptanceRuns(runs, sha) {
  const latest = runs.find((run) => run.headSha === sha)
  if (!latest) return { verdict: 'none', url: '' }
  if (latest.status !== 'completed') return { verdict: 'pending', url: latest.url }
  return { verdict: latest.conclusion === 'success' ? 'confirmed' : 'failed', url: latest.url }
}

export function fetchRuns(repo, sha) {
  const out = execFileSync(
    'gh',
    ['run', 'list', '-R', repo, '--workflow', WORKFLOW, '--commit', sha, '--json', 'headSha,status,conclusion,url'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  )
  return JSON.parse(out)
}

const MESSAGES = {
  waiting: (minutes) => `⏳ acceptance 빌드 대기 중... (최대 ${minutes}분)`,
  confirmed: (sha) => `✅ acceptance 배포 확인: ${sha.slice(0, 7)}`,
  failed: (url) => `⚠️ acceptance 빌드 실패 — ${url}`,
  timeout: (minutes) => `⚠️ acceptance 배포 미확인 — ${minutes}분이 지나도 acceptance 빌드가 끝나지 않았습니다.`,
  none: (minutes) => `⚠️ acceptance 배포 미확인 — ${minutes}분 동안 이 커밋의 acceptance 실행을 찾지 못했습니다.`,
  unreadable: (why) => `⚠️ acceptance 배포 미확인 — 실행 상태를 읽지 못했습니다 (${why})`,
}

const STILL_WAITING = ['pending', 'none']

export async function acceptanceRunExitCode(sha, readRuns, print, { pollMs, timeoutMs, sleep: wait }) {
  const minutes = timeoutMs / 60_000
  print(MESSAGES.waiting(minutes))
  let result
  for (let waited = 0; ; waited += pollMs) {
    try {
      result = judgeAcceptanceRuns(readRuns(), sha)
    } catch (error) {
      print(MESSAGES.unreadable(String(error.stderr || error.message).trim()))
      return 1
    }
    if (!STILL_WAITING.includes(result.verdict) || waited >= timeoutMs) break
    await wait(pollMs)
  }
  if (result.verdict === 'confirmed') {
    print(MESSAGES.confirmed(sha))
    return 0
  }
  if (result.verdict === 'failed') print(MESSAGES.failed(result.url))
  else if (result.verdict === 'pending') print(MESSAGES.timeout(minutes))
  else print(MESSAGES.none(minutes))
  return 1
}

const isMain = process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])
if (isMain) {
  const [url = '', sha = ''] = process.argv.slice(2)
  const print = (line) => process.stdout.write(`${line}\n`)
  const repo = repoFromReleaseUrl(url)
  if (!repo || !/^[0-9a-f]{40}$/.test(sha)) {
    print(`⚠️ acceptance 배포 미확인 — 인자가 잘못됐습니다 (url=${url}, sha=${sha})`)
    process.exit(1)
  }
  process.exit(await acceptanceRunExitCode(sha, () => fetchRuns(repo, sha), print, WAIT_FOR_RUN))
}
