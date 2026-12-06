// How long something has waited, counted once for every panel (#200039722): "now", whole minutes, or whole hours.
export type WaitedCount = { unit: "now" } | { unit: "minutes" | "hours"; count: number };

export function waitedCount(since: number, now: number): WaitedCount {
  const minutes = Math.floor((now - since) / 60_000);
  if (minutes < 1) return { unit: "now" };
  if (minutes < 60) return { unit: "minutes", count: minutes };
  return { unit: "hours", count: Math.floor(minutes / 60) };
}

// How long something has been waiting, for a line on the Flip: "just now", "3 min", "9 h".
export function waitedText(since: number, now: number): string {
  const waited = waitedCount(since, now);
  if (waited.unit === "now") return "just now";
  return `${waited.count} ${waited.unit === "minutes" ? "min" : "h"}`;
}

const twoDigits = (n: number) => String(n).padStart(2, "0");

// The big number on the R1's big tile (#200039622) and the Flip's big card (#200039682): how long the Dev has waited at
// this stage. "04:12" under an hour, "2H05" from an hour on — five characters at most, so it fits the R1's tile at 104px.
export function clockText(since: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${twoDigits(minutes)}:${twoDigits(seconds % 60)}`;
  return `${Math.floor(minutes / 60)}H${twoDigits(minutes % 60)}`;
}

// A stop's time in its chip (#200039698, R1Ask): m:ss, minutes counting on past an hour — as the lost Mac's time.
export function chipClockText(since: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(seconds / 60)}:${twoDigits(seconds % 60)}`;
}

// The big number for a stage that may have no start time (#200039682): a dash then, the same on the Flip and the R1.
export const NO_TIME = "–";
export const bigWaitedText = (since: number | undefined, now: number) => (since === undefined ? NO_TIME : clockText(since, now));
