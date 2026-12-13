// What the panel ran for a Dev, and when (#200039764), read from the runner's run log (run-action.ts) on each poll: the
// moment it pressed the Dev's ready and the moment it pressed the PR button (or sent "PR해", before 2.2.0), so the card's stage begins then — the runner knows
// the press at once, before ready's ran file, Tracker Boot or GitHub say anything. null when the panel never did.
import { PR_IT } from "./next-actions.ts";
import { readRecords, runLogOf, type RunRecord } from "./run-action.ts";

export type PanelTimes = { readyPressedAt(product: string, dev: string): number | null; prItSentAt(product: string, dev: string): number | null };

function latestAt(configDir: string, product: string, dev: string, matches: (record: RunRecord) => boolean): number | null {
  const found = readRecords(runLogOf(configDir)).filter((record) => record.product === product && record.dev === dev && matches(record));
  const at = found.length === 0 ? NaN : Date.parse(found[found.length - 1].at);
  return Number.isNaN(at) ? null : at;
}

export function createPanelTimes(configDir: string): PanelTimes {
  return {
    readyPressedAt: (product, dev) => latestAt(configDir, product, dev, (record) => "command" in record && record.command === `ready-${dev}.command`),
    prItSentAt: (product, dev) =>
      latestAt(configDir, product, dev, (record) => ("say" in record && PR_IT.includes(record.say)) || ("command" in record && record.command === `pr-${dev}.command`)),
  };
}
