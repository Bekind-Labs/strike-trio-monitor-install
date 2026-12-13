// Typing a sentence into a Dev's own Claude Code session (#200039290): a fixed sentence, or the PM session's one-line
// reply to a Dev's question (#200039301). Only into a registered Dev's session, only at the input prompt (dev-session.ts
// promptOf — the screen decides, #200039724), one at a time per session, and sent only once the session took it as a
// prompt (#200039688). Pressed while the Dev is not at the prompt — working, or a dialog open — it is held
// (held-sentences.ts), never typed mid-turn, and sent by deliverAll() once the Dev is; it is dropped unsent once the PM
// session sets a new next action for that Dev. run-action.ts holds the sentence a decline tells the Dev the same way.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { HeldSentence, NextAction } from "../src/monitor/types.ts";
import { TAKEN_WAIT_MS, type ActionResponse } from "../src/monitor/wire.ts";
import type { Project } from "./config.ts";
import type { Mark, TakenWatch, Tmux } from "./dev-session.ts";
import { createHeldSentences, type Held } from "./held-sentences.ts";
import { isFixedSentence, isOneLineReply, type Log } from "./next-actions.ts";
import { sessionName } from "./session-stops.ts";

// The Dev side a sentence goes to: whether the Dev is at the input prompt (dev-session.ts promptOf), tmux, and whether
// the session took what was typed (#200039688): a mark before the keys, then a watch for a prompt after it
// (dev-session.ts promptMark, createTakenWatch).
export type DevSession = { atPrompt(repo: string, dev: string): boolean; tmux: Tmux; mark(repo: string, dev: string, say: string): Mark; taken: TakenWatch };

// Writes what was sent to the run log, under the id that counts it as run.
export type Record = (at: { dev: string; id: string }, what: { say: string }, product: string) => void;

export type Sentence = NextAction & ({ kind: "say" } | { kind: "answer" });

// The monitor's connection check (#200039963), sent from the setup page's SEND A TEST: harmless mid-work, it asks for
// no action. Its reply is not a stop (commands/lib/asked-stop.mjs isCheckReply). It goes in the language of the last
// real sentence sent to that Dev — PM approved both wordings 2026-12-08.
export const CHECK_SENTENCES = { ko: "모니터 연결 확인 — 할 일 없음. 확인이라고만 답해줘", en: "Monitor connection check — nothing to do. Just reply ok" };
const CHECKS: string[] = Object.values(CHECK_SENTENCES);
const isCheckSentence = (text: unknown) => typeof text === "string" && CHECKS.includes(text);
// Korean if what was typed last has Hangul in it — the Korean check does too, so a test keeps the language.
const checkAfter = (say: string) => (/[가-힣]/.test(say) ? CHECK_SENTENCES.ko : CHECK_SENTENCES.en);

// Whether the last sentence typed into a Dev's session got in (#200039963): reached (the session took it) or not-taken
// (the keys went in, no prompt followed). testNotSent: SEND A TEST found the Dev away from its prompt and sent nothing.
// In memory only: after a restart a Dev has none until its next sentence.
export type LastSentence = { product: string; dev: string; result: "reached" | "not-taken"; at: number; testNotSent?: true };

// What the setup page shows of a held sentence (#200039758): whose, what, and whether it is the first-time check.
export type SetupHeld = { product: string; dev: string; say: string; check?: true };
const FIRST_CHECK = "first-check";

const NOT_TAKEN = `no prompt within ${TAKEN_WAIT_MS / 1000} s`;

// The id of the next action the PM session set for this Dev now — pending or already run — or null when there is none.
function currentActionId(repo: string, dev: string): string | null {
  try {
    const id = (JSON.parse(readFileSync(join(repo, ".strike-trio", "next", `${dev}.json`), "utf8")) as { id?: unknown }).id;
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}

type Options = { configDir: string; projects: () => Project[]; devSession: DevSession; record: Record; now: () => number; log: Log };

export function createDevSentences({ configDir, projects, devSession, record, now, log }: Options) {
  const heldSentences = createHeldSentences({ configDir, log });
  const typing = new Set<string>();
  // Per Dev session: its last result, and what was typed — only to pick the check's language, never shown or saved.
  const last = new Map<string, LastSentence>();
  const lastSay = new Map<string, string>();

  // Types a sentence into a registered Dev's session, only while that Dev is at the input prompt. allowed: the
  // sentence is one this kind may send — a fixed sentence, or the PM session's one-line reply.
  async function typeInto(project: Project, dev: string, say: string, allowed: (text: unknown) => boolean): Promise<ActionResponse> {
    const target = `“${say}” to ${project.product} · ${dev}`;
    if (!project.devs.includes(dev) || !allowed(say)) {
      log(`⚠️ Refused to send ${target}: not a sentence this Dev may be sent`);
      return { ok: false, error: "not-allowed" };
    }
    const session = sessionName(project.repo, dev);
    // One sentence at a time per Dev session: while one waits to be taken, the held loop must not type into it.
    if (typing.has(session)) return { ok: false, error: "not-at-prompt" };
    typing.add(session);
    try {
      if (!devSession.atPrompt(project.repo, dev) || !(await devSession.tmux.hasSession(session))) return { ok: false, error: "not-at-prompt" };
      return await typeAndWatch(project, dev, session, say, target);
    } finally {
      typing.delete(session);
    }
  }

  // Typed is not sent: only a prompt the session took counts (#200039688). Not taken stays out of the run log, so
  // the same button can send it again — once per press.
  async function typeAndWatch(project: Project, dev: string, session: string, say: string, target: string): Promise<ActionResponse> {
    const before = devSession.mark(project.repo, dev, say);
    try {
      await devSession.tmux.send(session, say);
    } catch (error) {
      log(`❌ Could not send ${target}: ${String(error)}`);
      return { ok: false, error: "failed" };
    }
    const took = await devSession.taken(project.repo, dev, before);
    last.set(session, { product: project.product, dev, result: took ? "reached" : "not-taken", at: now() });
    lastSay.set(session, say);
    return took ? { ok: true } : { ok: false, error: "not-taken" };
  }

  const notTaken = (say: string, project: Project, dev: string, why: string) => log(`⚠️ “${say}” was not taken by ${project.product} · ${dev}: ${NOT_TAKEN} (${why})`);

  // A press: sent now at the input prompt, otherwise held (#200039724) — a busy Dev is no reason to refuse.
  async function send(action: Sentence, project: Project): Promise<ActionResponse> {
    const say = action.kind === "say" ? action.say : action.answer;
    const reply = await typeInto(project, action.dev, say, action.kind === "say" ? isFixedSentence : isOneLineReply);
    if (!reply.ok) {
      if (reply.error === "not-at-prompt") return holdPressed(action, project, say);
      if (reply.error === "not-taken") notTaken(say, project, action.dev, `next action ${action.id}`);
      return reply;
    }
    record(action, { say }, project.product);
    log(`▶️ Sent “${say}” to ${project.product} · ${action.dev} (next action ${action.id})`);
    return { ok: true };
  }

  function holdPressed(action: Sentence, project: Project, say: string): ActionResponse {
    const already = heldSentences.all().some((held) => held.repo === project.repo && held.dev === action.dev && held.action === action.id);
    if (!already) {
      heldSentences.hold({ product: project.product, repo: project.repo, dev: action.dev, say, since: now(), action: action.id, record: action.id, ...(action.kind === "answer" ? { reply: true as const } : {}) });
      log(`⏸ Holding “${say}” to ${project.product} · ${action.dev} until ${action.dev} is at the input prompt (next action ${action.id})`);
    }
    return { ok: true, held: true };
  }

  // Sends a held sentence if its Dev is at the prompt now; otherwise it stays held for the next try. One whose next
  // action is no longer the Dev's is dropped unsent: a held sentence never outlives the action it came from.
  async function deliver(held: Held): Promise<void> {
    const project = projects().find((p) => p.repo === held.repo);
    if (!project) return; // Unregistered meanwhile: keep it shown rather than send it anywhere.
    if (held.check) return deliverCheck(held, project);
    const why = held.record === held.action ? `held, next action ${held.action}` : `after decline ${held.action}`;
    if (currentActionId(project.repo, held.dev) !== held.action) {
      heldSentences.drop(held);
      log(`⚠️ Dropped “${held.say}” to ${project.product} · ${held.dev} — the PM session set a new next action after ${held.action}. Not sent.`);
      return;
    }
    const reply = await typeInto(project, held.dev, held.say, held.reply ? isOneLineReply : isFixedSentence);
    if (!reply.ok) {
      if (reply.error === "not-taken") notTaken(held.say, project, held.dev, why);
      return;
    }
    heldSentences.drop(held);
    record({ dev: held.dev, id: held.record }, { say: held.say }, project.product);
    log(`▶️ Sent “${held.say}” to ${project.product} · ${held.dev} (${why})`);
  }

  // A held first-time check comes from no next action and is not a press: it goes in at the prompt, and the run log
  // never counts it.
  async function deliverCheck(held: Held, project: Project): Promise<void> {
    const reply = await typeInto(project, held.dev, held.say, isCheckSentence);
    if (!reply.ok) {
      if (reply.error === "not-taken") notTaken(held.say, project, held.dev, "held first-time check");
      return;
    }
    heldSentences.drop(held);
    log(`▶️ Sent the held first-time check to ${project.product} · ${held.dev}`);
  }

  // The first-time check (#200039758), once per Dev after the first pairing, with no button: reached when the session
  // took it; otherwise held, to go in at the prompt. A Dev with a real sentence held is skipped — holding is one per
  // Dev, and the check never replaces a real sentence.
  async function checkOnce(project: Project, dev: string): Promise<"reached" | "held"> {
    const heldFor = () => heldSentences.all().some((held) => held.repo === project.repo && held.dev === dev);
    if (heldFor()) return "held";
    const typed = lastSay.get(sessionName(project.repo, dev));
    const say = typed ? checkAfter(typed) : CHECK_SENTENCES.ko;
    const reply = await typeInto(project, dev, say, isCheckSentence);
    if (reply.ok) {
      log(`▶️ Sent the first-time check to ${project.product} · ${dev}`);
      return "reached";
    }
    if (reply.error === "not-taken") notTaken(say, project, dev, "first-time check");
    // A real sentence pressed while the check was typing is held already: it stays, and the check gives way.
    if (!heldFor()) {
      heldSentences.hold({ product: project.product, repo: project.repo, dev, say, since: now(), action: FIRST_CHECK, record: FIRST_CHECK, check: true });
      log(`⏸ Holding the first-time check to ${project.product} · ${dev} until ${dev} is at the input prompt`);
    }
    return "held";
  }

  // SEND A TEST (#200039963): the check, through the same prompt check and taken watch as a panel sentence. Never
  // held — a test typed long after the press proves nothing — and it never touches a held real sentence.
  async function sendTest(product: string, dev: string): Promise<ActionResponse> {
    const project = projects().find((p) => p.product === product && p.devs.includes(dev));
    const session = project && sessionName(project.repo, dev);
    const before = session && last.get(session);
    const typed = session && lastSay.get(session);
    if (!project || !session || !before || !typed) {
      log(`⚠️ Refused the connection check to ${product} · ${dev}: no sentence was sent to that Dev yet`);
      return { ok: false, error: "not-allowed" };
    }
    const say = checkAfter(typed);
    const reply = await typeInto(project, dev, say, isCheckSentence);
    if (reply.ok) log(`▶️ Sent the connection check to ${product} · ${dev}`);
    else if (reply.error === "not-taken") notTaken(say, project, dev, "connection check");
    else if (reply.error === "not-at-prompt") {
      last.set(session, { ...before, testNotSent: true });
      log(`⏸ Did not send the connection check to ${product} · ${dev}: ${dev} is not at the input prompt`);
    }
    return reply;
  }

  return {
    send,
    hold: (held: Held) => heldSentences.hold(held),
    deliver,
    async deliverAll() {
      for (const held of heldSentences.all()) await deliver(held);
    },
    lastSentences: (): LastSentence[] => [...last.values()],
    sendTest,
    checkOnce,
    heldForSetup: (): SetupHeld[] => heldSentences.all().map(({ product, dev, say, check }) => ({ product, dev, say, ...(check ? { check } : {}) })),
    // The panel shows only sentences from its own buttons: a held check is the setup page's.
    held: (): HeldSentence[] => heldSentences.all().filter((held) => !held.check).map(({ product, dev, say, since, action }) => ({ product, dev, say, since, action })),
  };
}
