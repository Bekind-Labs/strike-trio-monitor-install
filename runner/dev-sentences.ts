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
    return (await devSession.taken(project.repo, dev, before)) ? { ok: true } : { ok: false, error: "not-taken" };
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

  return {
    send,
    hold: (held: Held) => heldSentences.hold(held),
    deliver,
    async deliverAll() {
      for (const held of heldSentences.all()) await deliver(held);
    },
    held: (): HeldSentence[] => heldSentences.all().map(({ product, dev, say, since, action }) => ({ product, dev, say, since, action })),
  };
}
