import type { LastRun, NotListening } from "../monitor/types";

// What the panel says while a product's PM session has left an event unread (#200039658). The panel cannot tell why
// (closed, compacted, listener expired, stuck on a prompt); saying anything in the PM session works for all of them.
export const NOT_LISTENING_TITLE = "PM session isn't listening";

export const notListeningAdvice = (product: string) => `Say anything in ${product}'s PM session — it will catch up`;

export const isDeaf = (product: string, notListening: NotListening[]) => notListening.some((w) => w.product === product);

// Under a ready started from the phone: a READY does not go through the PM session, so it would not hear the push.
export function startedNotHeardText(lastRun: LastRun | undefined, notListening: NotListening[]): string | null {
  if (!lastRun || !("command" in lastRun) || lastRun.command !== `ready-${lastRun.dev}.command`) return null;
  if (!isDeaf(lastRun.product, notListening)) return null;
  return `${lastRun.product}'s PM session isn't listening — say anything in it so it hears ${lastRun.dev}'s push`;
}
