// Answers a Dev's stop from the phone: a permission prompt (#200039300, spike #200039295) or a question (#200039396).
// The hook (commands/lib/permission-wait.mjs) waits for <state dir>/<session>.answer.json with its own stop's id; this
// writes that file — and only when, read fresh at the press:
//   - the id is the current permission stop of a registered project's Dev (otherwise it was answered in the
//     terminal first, and nothing is sent);
//   - the hook still waits for that very id and is alive (otherwise only the terminal can answer it now);
//   - the Dev's screen does not show its input box again (#200039302): "Yes" in the terminal sends the hook no
//     signal, so it keeps waiting while the command runs — but the prompt has left the screen. A screen that
//     cannot be read says nothing: the hook still decides;
//   - the phone could show what it asks to do: nothing is allowed that nobody saw;
//   - the phone has not answered it already.
// The answer is allow (once) or deny — there is no "always allow"; the hook cannot return one.
// A stop the phone answered is hidden at once, so its card clears before the Dev's next state arrives.
//
// A question dialog is answered the same way (#200039396): pick names only the option's place among those the phone
// showed; the hook takes the question and the label from what the dialog itself asked. Only a question the phone
// can answer (one question, single choice — session-stops.ts) is picked.
import { renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { NextAction, PermissionDecision, Stop } from "../src/monitor/types.ts";
import type { ActionError, ActionResponse } from "../src/monitor/wire.ts";
import type { Project } from "./config.ts";
import { inputBoxOf, type ReadScreen } from "./dev-session.ts";
import { readStops, sessionName, waitsFor, type IsAlive } from "./session-stops.ts";

type Options = { stateDir: string; projects: () => Project[]; alive: IsAlive; readScreen: ReadScreen; log: (message: string) => void };

// While a permission prompt is open it takes the input box's place (seen on the Mac, Bash and file prompts).
function promptLeftScreen(readScreen: ReadScreen, session: string): boolean {
  const screen = readScreen(session);
  return screen !== null && inputBoxOf(screen) !== "absent";
}

const DONE: Record<PermissionDecision, string> = { allow: "Allowed once", deny: "Denied" };

const sameDev = (a: { product: string; dev: string }, b: { product: string; dev: string }) => a.product === b.product && a.dev === b.dev;

type Picked = { product: string; dev: string; since: number; at: number };

export function createStopAnswerer({ stateDir, projects, alive, readScreen, log }: Options): {
  answer(id: string, decision: PermissionDecision): ActionResponse;
  pick(id: string, option: number): ActionResponse;
  hide(stops: Stop[]): Stop[];
  settled(actions: NextAction[]): NextAction[];
} {
  const answered = new Set<string>();
  const picked: Picked[] = [];

  // The checks a permission prompt and a question share, read fresh at the press. ok: the stop and its session.
  function waitingStop(id: string, kind: Stop["kind"]): { stop: Stop; session: string } | { error: ActionError } {
    if (answered.has(id)) return { error: "already-ran" };
    const registered = projects();
    const stop = readStops(registered, stateDir, alive).find((s) => s.kind === kind && s.id === id);
    const project = stop && registered.find((p) => p.product === stop.product && p.devs.includes(stop.dev));
    if (!stop || !project) return { error: "answered-at-mac" };
    const session = sessionName(project.repo, stop.dev);
    if (!waitsFor(stateDir, session, id, alive)) return { error: "not-waiting" };
    if (promptLeftScreen(readScreen, session)) return { error: "answered-at-mac" };
    return { stop, session };
  }

  function send(session: string, id: string, answer: { decision: PermissionDecision } | { option: number }) {
    const file = join(stateDir, `${session}.answer.json`);
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify({ v: 1, id, ...answer }), { mode: 0o600 });
    renameSync(tmp, file);
    answered.add(id);
  }

  return {
    answer(id, decision) {
      const found = waitingStop(id, "permission");
      if ("error" in found) return { ok: false, error: found.error };
      const { stop, session } = found;
      if (!stop.request) return { ok: false, error: "not-allowed" };
      send(session, id, { decision });
      log(`▶️ ${DONE[decision]} from the phone: ${stop.product} · ${stop.dev} (permission ${id})`);
      return { ok: true };
    },
    pick(id, option) {
      const found = waitingStop(id, "question");
      if ("error" in found) return { ok: false, error: found.error };
      const { stop, session } = found;
      const label = stop.answerable && Number.isInteger(option) ? stop.questions?.[0]?.options[option]?.label : undefined;
      if (label === undefined) return { ok: false, error: "not-allowed" };
      send(session, id, { option });
      picked.push({ product: stop.product, dev: stop.dev, since: stop.since, at: Date.now() });
      log(`▶️ Answered “${label}” from the phone: ${stop.product} · ${stop.dev} (question ${id})`);
      return { ok: true };
    },
    hide: (stops) => stops.filter((stop) => stop.id === undefined || !answered.has(stop.id)),
    // An answer the PM session set while a question the phone answered was open was for that question.
    settled: (actions) =>
      actions.filter((action) => action.kind !== "answer" || !picked.some((p) => sameDev(p, action) && action.createdAt >= p.since && action.createdAt <= p.at)),
  };
}

// The PM session's permission advice belongs to the stop it was set for — the same Dev's permission stop, set
// after it stopped (advice from before was for an earlier prompt). It never shows as a next action of its own.
// Its answer to a question the phone can answer is its pick (#200039396) when it names one of the options; that
// answer is then no sentence to send. An answer that is none of the options stays one — the phone offers no free text.
export function withAdvice(stops: Stop[], nextActions: NextAction[]): { stops: Stop[]; nextActions: NextAction[] } {
  const setFor = (stop: Stop) => (action: NextAction) => sameDev(action, stop) && action.createdAt >= stop.since;
  const picks = new Set<string>();
  // A message stop gives way to the PM session's answer or sentence for its Dev (#200039689): the panel then shows
  // that to send, and the Dev clears the stop when it takes the prompt. READY for its Dev gives way too (#200039704):
  // the PM moved the Dev on to its next story, and READY must show.
  const givesWay = (action: NextAction) => action.kind === "answer" || action.kind === "say" || (action.kind === "command" && action.command === `ready-${action.dev}.command`);
  const gaveWay = (stop: Stop) => stop.kind === "message" && nextActions.some((a) => givesWay(a) && setFor(stop)(a));
  return {
    stops: stops.filter((stop) => !gaveWay(stop)).map((stop) => {
      if (stop.kind === "message") return stop;
      if (stop.kind === "permission") {
        const latest = nextActions.filter((a): a is NextAction & { kind: "permission" } => a.kind === "permission").filter(setFor(stop)).at(-1);
        return latest ? { ...stop, advice: { decision: latest.decision, ...(latest.reason ? { reason: latest.reason } : {}) } } : stop;
      }
      const options = stop.answerable ? (stop.questions?.[0]?.options ?? []) : [];
      const optionOf = (action: NextAction & { kind: "answer" }) => options.findIndex((o) => o.label === action.answer.trim());
      const named = nextActions
        .filter((a): a is NextAction & { kind: "answer" } => a.kind === "answer")
        .filter(setFor(stop))
        .filter((action) => optionOf(action) >= 0);
      named.forEach((action) => picks.add(action.id));
      const latest = named.at(-1);
      return latest ? { ...stop, pick: { option: optionOf(latest), ...(latest.reason ? { reason: latest.reason } : {}) } } : stop;
    }),
    nextActions: nextActions.filter((action) => action.kind !== "permission" && !picks.has(action.id)),
  };
}
