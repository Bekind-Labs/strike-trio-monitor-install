// Keeps slow answers (Tracker Boot, git) for the phone's track cards (#200039284, #200039379). A phone poll
// never waits: it gets the last answer at once, and a fresh ask goes out in the background at most once per
// key every ttlMs. A failed ask (null or thrown) keeps the last answer and also waits out the TTL, so an
// unreachable source is not asked on every poll.
type Entry<A> = { answer: A | null; askedAt: number | null; asking: boolean };

export type AnswerBook<A> = { answerOf(key: string, ask: () => Promise<A | null>): A | null };

export function createAnswerBook<A>({ ttlMs, now }: { ttlMs: number; now: () => number }): AnswerBook<A> {
  const entries = new Map<string, Entry<A>>();

  function start(entry: Entry<A>, ask: () => Promise<A | null>) {
    entry.asking = true;
    entry.askedAt = now();
    void ask()
      .then((answer) => void (answer !== null && (entry.answer = answer)))
      .catch(() => {})
      .finally(() => (entry.asking = false));
  }

  return {
    answerOf(key, ask) {
      let entry = entries.get(key);
      if (!entry) entries.set(key, (entry = { answer: null, askedAt: null, asking: false }));
      const due = entry.askedAt === null || now() - entry.askedAt >= ttlMs;
      if (due && !entry.asking) start(entry, ask);
      return entry.answer;
    },
  };
}
