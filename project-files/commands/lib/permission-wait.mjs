// 권한 확인 창에서 폰의 답을 기다린다 (#200039300, 시험 #200039295).
// session-state.sh가 권한 확인 창의 상태를 쓴 뒤 같은 id로 exec한다:  node permission-wait.mjs <세션> <id>
// 환경: STRIKE_STATE_DIR(상태 hook과 같은 폴더) · STRIKE_PERMISSION_WAIT_SECONDS(시험용, 기본 29분)
//       · STRIKE_PERMISSION_POLL_MS(시험용)
//
// 기다리는 동안 터미널의 창도 살아 있다 — 어느 쪽에서 먼저 답해도 된다.
//   - <세션>.wait.json에 {id, pid}를 쓴다: 실행기는 이 id를 지금 기다리는 hook이 살아 있을 때만 답을 쓴다.
//   - 실행기가 <세션>.answer.json에 같은 id로 allow/deny를 쓰면 Claude Code가 읽는 결정을 출력한다.
//   - 질문 창(AskUserQuestion, #200039396)이면 실행기는 고른 선택지의 자리(option)만 쓴다. 질문과 선택지 이름은
//     창이 실제로 물은 것(<세션>.ask.json, 같은 id)에서 가져와 allow + updatedInput.answers로 답한다(시험 #200039295).
//     질문 하나·하나만 고르는 창만 받는다 — 나머지는 터미널에서 답한다.
//     다른 id의 답은 건드리지 않는다 — 늦은 답이 다음 창에 떨어지지 않게(요청마다 id, 입력에 tool_use_id가 없다).
//   - 상태의 id가 바뀌면(터미널에서 Yes) 아무것도 출력하지 않고 끝난다. 터미널에서 No·Esc면 SIGTERM이 온다 —
//     그 뒤엔 hook 이벤트가 없어 상태를 answered로 바꾼다(idle 아님: 다음 실제 이벤트 전까지 문장을 보내지 않는다).
//   - 시간이 다 되면 아무것도 출력하지 않고 끝난다: hook만 끝나고 터미널의 창은 그대로 남는다.
// 패널이 이 프로젝트를 켜 두지 않았으면(panel-registered.mjs가 on이 아니면, #200040236) 기다리지 않고 바로 끝난다 —
// 패널 없는 프로젝트처럼 터미널의 창만 남는다. 프로젝트는 이 파일이 있는 곳(<프로젝트>/commands/lib)으로 정한다.
// "항상 허용"은 없다 — hook이 돌려줄 수 있는 답은 allow/deny뿐이다.
// 상태 hook과 같은 안전 규칙: 네트워크 없음, 결정 말고는 출력 없음, 항상 exit 0.
import { readFileSync, rmSync, writeFileSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { panelRegistration } from './panel-registered.mjs'

// hook timeout(install-session-hooks.mjs, 1800초)보다 먼저 스스로 끝난다 — 강제로 끊기지 않게.
export const WAIT_SECONDS = 29 * 60
const POLL_MS = 250
export const DENY_MESSAGE = 'Denied from the phone by the PM.'

// decision: 'allow' · 'deny' · 또는 질문 창의 답 { updatedInput }.
export function hookOutput(decision) {
  const behavior =
    decision === 'allow' ? { behavior: 'allow' }
    : decision === 'deny' ? { behavior: 'deny', message: DENY_MESSAGE }
    : { behavior: 'allow', updatedInput: decision.updatedInput }
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: behavior } })
}

// 고른 자리의 선택지로 질문 창의 입력을 채운다. 창이 이 id로 남긴 입력이 없거나, 질문이 하나가 아니거나,
// 여러 개를 고르는 창이거나, 그 자리에 선택지가 없으면 null — 터미널에서 답한다.
export function answeredInput(ask, id, option) {
  if (ask?.id !== id || ask.input?.tool_name !== 'AskUserQuestion' || !Number.isInteger(option)) return null
  const toolInput = ask.input.tool_input
  const questions = toolInput?.questions
  if (!Array.isArray(questions) || questions.length !== 1) return null
  const [{ question, options, multiSelect }] = questions
  const label = Array.isArray(options) ? options[option]?.label : undefined
  if (multiSelect === true || typeof question !== 'string' || typeof label !== 'string') return null
  return { updatedInput: { ...toolInput, answers: { [question]: label } } }
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, text, { mode: 0o600 })
  renameSync(tmp, file)
}

const seconds = (value, fallback) => (value !== undefined && /^\d+$/.test(value) ? Number(value) : fallback)

async function wait(dir, session, id) {
  const files = {
    state: path.join(dir, `${session}.json`),
    answer: path.join(dir, `${session}.answer.json`),
    ask: path.join(dir, `${session}.ask.json`),
    wait: path.join(dir, `${session}.wait.json`),
  }
  // 지금도 이 id를 기다리는 표시일 때만 지운다 — 다음 창의 hook이 이미 자기 것을 썼을 수 있다.
  const leave = () => {
    if (readJson(files.wait)?.id === id) rmSync(files.wait, { force: true })
  }
  // No·Esc in the terminal stop this hook, and no other hook event follows (seen on the Mac): the state would
  // keep saying permission and the phone would keep the card. answered is not idle — nothing is typed into the
  // Dev until its next real event writes the state again. A newer state is left alone. at is when it was answered:
  // the phone says so (#200039302).
  process.on('SIGTERM', () => {
    const state = readJson(files.state)
    if (state?.id === id) {
      try {
        writeAtomic(files.state, JSON.stringify({ ...state, state: 'answered', at: Math.floor(Date.now() / 1000), id: `${id}-answered` }))
      } catch {
        // The next real event writes the state.
      }
    }
    leave()
    process.exit(0)
  })
  writeAtomic(files.wait, JSON.stringify({ v: 1, id, pid: process.pid }))

  const pollMs = seconds(process.env.STRIKE_PERMISSION_POLL_MS, POLL_MS)
  const giveUpAt = Date.now() + seconds(process.env.STRIKE_PERMISSION_WAIT_SECONDS, WAIT_SECONDS) * 1000
  try {
    while (Date.now() < giveUpAt) {
      const answer = readJson(files.answer)
      if (answer?.id === id) {
        const decision = answer.decision === 'allow' || answer.decision === 'deny' ? answer.decision : answeredInput(readJson(files.ask), id, answer.option)
        if (decision) {
          rmSync(files.answer, { force: true })
          return decision
        }
      }
      if (readJson(files.state)?.id !== id) return null
      await new Promise((resolve) => setTimeout(resolve, pollMs))
    }
    return null
  } finally {
    leave()
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [session, id] = process.argv.slice(2)
  const dir = process.env.STRIKE_STATE_DIR || path.join(homedir(), 'Library', 'Application Support', 'strike-trio', 'session-state')
  try {
    const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
    const decision = session && id && panelRegistration(project) === 'on' ? await wait(dir, session, id) : null
    if (decision) process.stdout.write(hookOutput(decision))
  } catch {
    // 기다리지 못하면 터미널의 창으로 답한다.
  }
  process.exit(0)
}
