// Sentences the runner holds until their Dev is at the input prompt (#200039292): after a decline is
// submitted from the phone, "PR 리뷰 읽고 반영해줘" waits here and the phone shows it until it is sent — and so does
// any sentence or reply pressed while its Dev was busy (#200039724). One per Dev. They live in memory and in <config dir>/held.json (0600) only so that a restart can say
// what it dropped: a new runner does not send them — a sentence typed long after the PM decided could
// land in a session that has moved on — it logs each one as lost, once, and starts empty.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HeldSentence } from "../src/monitor/types.ts";
import type { Log } from "./next-actions.ts";

// record: the id the run log keeps it under once sent. reply: the PM session's one-line reply, checked as one.
// check: the first-time check (#200039758), from no next action and never in the run log.
export type Held = HeldSentence & { repo: string; record: string; reply?: true; check?: true };

const clock = (at: number) => new Date(at).toISOString();

function readLeftover(file: string): Held[] {
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(value) ? (value as Held[]) : [];
  } catch {
    return []; // None held, or a file we cannot read: nothing to report.
  }
}

export function createHeldSentences({ configDir, log }: { configDir: string; log: Log }) {
  const file = join(configDir, "held.json");
  for (const lost of readLeftover(file)) {
    log(`⚠️ Lost “${lost.say}” to ${lost.product} · ${lost.dev} (held since ${clock(lost.since)}) — the runner restarted before ${lost.dev} was at the input prompt. Not sent.`);
  }
  rmSync(file, { force: true });

  let held: Held[] = [];
  const save = () => (held.length === 0 ? rmSync(file, { force: true }) : writeFileSync(file, JSON.stringify(held), { mode: 0o600 }));

  return {
    hold(sentence: Held) {
      held = [...held.filter((h) => !(h.repo === sentence.repo && h.dev === sentence.dev)), sentence];
      save();
    },
    drop(sentence: Held) {
      held = held.filter((h) => h !== sentence);
      save();
    },
    all: (): Held[] => held,
  };
}
