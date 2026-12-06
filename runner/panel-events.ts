// The panel's judgements in the project's events file, the one the PM session already hears (#200039656): one line
// per Accept or Reject, keyed <kind>:<story>:<merge sha or report id>. Shared by panel-accept.ts and panel-reject.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { appendEvents, PM_EVENTS_FILE } from "../commands/lib/stage-watch.mjs";

export type PanelRecord = { at: string; story: string; what: string };

const readFileSafe = (file: string) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};

// The records of one kind in the events file, as [time, story, merge sha or report id].
export function panelRecords(repo: string, kind: string): PanelRecord[] {
  return readFileSafe(join(repo, PM_EVENTS_FILE)) // "" when there are no events yet
    .split("\n")
    .flatMap((line) => {
      const [at, key] = line.split("\t");
      const [found, story, what] = key?.split(":") ?? [];
      return found === kind && story && what ? [{ at, story, what }] : [];
    });
}

// One line in the events file the PM session hears. appendEvents gives up quietly when it cannot take the file's
// lock: only a line that is there counts.
export function tellPm(repo: string, line: { key: string; text: string }, now: number, log: (line: string) => void) {
  try {
    appendEvents(repo, [line], now);
  } catch (error) {
    log(`❌ Could not tell the PM session (${line.key}): ${String(error)}`);
    return;
  }
  if (!readFileSafe(join(repo, PM_EVENTS_FILE)).includes(`\t${line.key}\t`)) log(`❌ Could not tell the PM session (${line.key}): the events file was busy`);
}
