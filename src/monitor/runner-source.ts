// Feeds the screen from the Mac runner (#200039282). It asks /api/state every interval: while the cable
// is out the asks fail, and the first one after re-plugging succeeds — that is the reconnect, with no
// extra machinery. Polling keeps the transport swappable (wire.ts); only this file knows it is HTTP.
//
// A sleeping Mac does not refuse the ask, it just never answers — so an ask that takes longer than
// timeoutMs counts as no answer (#200039285; spike #200039281: check every 2 s, 3 s without an answer
// is disconnected). The browser pauses timers while the page is hidden, so coming back to the front
// asks at once instead of waiting out a stale timer.
import type { Follower } from "./follow-runner";
import type { MonitorSource, MonitorState } from "./types";
import { bearer, declineAnswerWithinMs, takenAnswerWithinMs, WIRE_VERSION, type ActionRequest, type ActionResponse, type AcceptRequest, type MacKeyRequest, type RejectRequest, type PermissionAnswerRequest, type QuestionAnswerRequest, type StateMessage } from "./wire";

type Options = {
  fetch: typeof globalThis.fetch;
  token: string | null;
  intervalMs: number;
  timeoutMs: number;
  now: () => number;
  onVisible: (listener: () => void) => () => void;
  // Follows the runner's version (#200039661): gets the runner's commit from every reply. Absent: the page never reloads.
  follower?: Follower;
};

export function createRunnerSource({ fetch, token, intervalMs, timeoutMs, now, onVisible, follower }: Options): MonitorSource {
  // Presses still on their way to the Mac: the follower waits for their answers before it reloads.
  let pressing = 0;

  // A press goes to the runner as JSON with the token; only a reply the runner could have sent counts.
  async function press(path: string, body: unknown, waitMs: number): Promise<ActionResponse> {
    if (!token) return { ok: false, error: "not-paired" };
    pressing++;
    try {
      const response = await answerWithin(waitMs, (signal) =>
        fetch(path, {
          method: "POST",
          headers: { authorization: bearer(token), "content-type": "application/json" },
          body: JSON.stringify(body),
          cache: "no-store",
          signal,
        }),
      );
      return asActionResponse(await response.json()) ?? { ok: false, error: "unreachable" };
    } catch {
      return { ok: false, error: "unreachable" };
    } finally {
      pressing--;
    }
  }

  return {
    // A button press (#200039291): only the id goes to the runner, which decides what that id runs.
    // A decline (#200039292) also sends the sha of the body shown, and waits while the Mac submits it with gh.
    // Anything else waits for the Mac to see a sentence taken (#200039688) — the phone does not know which ids are
    // sentences, and a command answers at once anyway.
    runAction(id, reviewSha) {
      const request: ActionRequest = { v: WIRE_VERSION, id, ...(reviewSha === undefined ? {} : { reviewSha }) };
      return press("/api/actions", request, reviewSha === undefined ? takenAnswerWithinMs : declineAnswerWithinMs);
    },
    // Allow once / Deny on a permission prompt (#200039300): the stop's id and the decision only.
    answerPermission(id, decision) {
      const request: PermissionAnswerRequest = { v: WIRE_VERSION, id, decision };
      return press("/api/permission", request, timeoutMs);
    },
    // An option picked in a Dev's question (#200039396): the stop's id and the option's place only.
    answerQuestion(id, option) {
      const request: QuestionAnswerRequest = { v: WIRE_VERSION, id, option };
      return press("/api/question", request, timeoutMs);
    },
    // Accept from the panel (#200039656): whose story only — the Mac checks it may be accepted.
    // report: the message id of a report-only Chore's report (#200039700).
    acceptStory(product, dev, story, report) {
      const request: AcceptRequest = { v: WIRE_VERSION, product, dev, story, ...(report === undefined ? {} : { report }) };
      return press("/api/accept", request, timeoutMs);
    },
    // Reject from the panel (#200039728): whose story only, as for an Accept — the Mac checks it may be rejected.
    rejectStory(product, dev, story) {
      const request: RejectRequest = { v: WIRE_VERSION, product, dev, story };
      return press("/api/reject", request, timeoutMs);
    },
    // A Mac key (#200039686): which key and how it was tapped (#200039705) only — the Mac knows the app.
    bringForward(key, gesture = "tap") {
      const request: MacKeyRequest = { v: WIRE_VERSION, key, gesture };
      return press("/api/mac-key", request, timeoutMs);
    },
    subscribe(listener) {
      if (!token) {
        listener({ tracks: [], connection: "not-paired" });
        return () => {};
      }

      // What the runner last said — kept on screen while it does not answer.
      let said: MonitorState = { tracks: [] };
      let lastSignalAt: number | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let asking = false;
      let stopped = false;
      const emit = (state: MonitorState) => stopped || listener(state);

      async function askOnce() {
        try {
          const response = await answerWithin(timeoutMs, (signal) =>
            fetch("/api/state", { headers: { authorization: bearer(token!) }, cache: "no-store", signal }),
          );
          if (response.status === 401) return emit({ tracks: [], connection: "not-paired" });
          if (!response.ok) throw new Error(`runner answered ${response.status}`);
          // Everything the runner says goes on screen, never a picked few: picking dropped stops and lastRun
          // without a sound (#200039297). connection and lastSignalAt are this side's — emit sets them.
          const message = (await response.json()) as StateMessage;
          // The DEMO DATA mark is the demo's alone (#200039691): the real panel never shows it.
          said = { ...message.state };
          delete said.demo;
          if (follower?.seen(message.runner.commit, pressing > 0)) said = { ...said, versionsDiffer: true };
          lastSignalAt = now();
          emit({ ...said, connection: "connected", lastSignalAt });
        } catch {
          emit({ ...said, connection: "reconnecting", lastSignalAt });
        }
      }

      async function ask() {
        if (asking || stopped) return;
        clearTimeout(timer);
        asking = true;
        await askOnce();
        asking = false;
        if (!stopped) timer = setTimeout(ask, intervalMs);
      }

      const stopWatchingPage = onVisible(() => void ask());
      void ask();
      return () => {
        stopped = true;
        clearTimeout(timer);
        stopWatchingPage();
      };
    },
  };
}

// Rejects if the request has not answered within ms, and aborts it — whether or not the transport
// honours the abort, the caller learns of the silence on time.
async function answerWithin<T>(ms: number, request: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const abort = new AbortController();
  let giveUp: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<never>((_, reject) => {
    giveUp = setTimeout(() => {
      abort.abort();
      reject(new Error(`runner did not answer within ${ms} ms`));
    }, ms);
  });
  try {
    return await Promise.race([request(abort.signal), tooLate]);
  } finally {
    clearTimeout(giveUp);
  }
}

// Only a reply the runner could have sent counts; anything else (a proxy's error page, a torn body) is unreachable.
function asActionResponse(body: unknown): ActionResponse | null {
  if (typeof body !== "object" || body === null) return null;
  const reply = body as Record<string, unknown>;
  if (reply.ok === true) return reply.held === true ? { ok: true, held: true } : { ok: true };
  return reply.ok === false && typeof reply.error === "string" ? (reply as ActionResponse) : null;
}

