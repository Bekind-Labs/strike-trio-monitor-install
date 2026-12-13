// Whether this Mac has finished the first-time setup, kept in <config dir>/onboarding.json. Two marks: paired, once a
// panel has used the key (#200039964), and done, once the first-time check reached or held every Dev (#200039758). From
// done on, the setup page is the everyday page — even with no panel on the cable or after PAIR AGAIN — and the
// one-time steps never come back. A record from before the check ({ done: true }) and a Mac paired before any record
// count as done, so a Mac in everyday use never runs the check. A missing or broken record counts as neither.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type Onboarding = { paired(): boolean; markPaired(): void; done(): boolean; markDone(): void };
type Marks = { paired: boolean; done: boolean };

function readMarks(file: string): Marks | null {
  try {
    const record = JSON.parse(readFileSync(file, "utf8")) as { paired?: unknown; done?: unknown };
    const done = record.done === true;
    return { paired: done || record.paired === true, done };
  } catch {
    return null;
  }
}

// pairedBefore: the pairing store says a panel used the key, for a Mac with no record yet.
export function openOnboarding(dir: string, { pairedBefore = false }: { pairedBefore?: boolean } = {}): Onboarding {
  const file = join(dir, "onboarding.json");
  const marks: Marks = readMarks(file) ?? { paired: pairedBefore, done: pairedBefore };
  const save = () => {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify({ ...marks, at: new Date().toISOString() }));
  };
  if (pairedBefore && readMarks(file) === null) save();
  return {
    paired: () => marks.paired,
    markPaired: () => {
      if (marks.paired) return;
      marks.paired = true;
      save();
    },
    done: () => marks.done,
    markDone: () => {
      if (marks.done) return;
      Object.assign(marks, { paired: true, done: true });
      save();
    },
  };
}
