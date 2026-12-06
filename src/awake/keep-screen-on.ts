// Keeps the phone's screen on while the monitor is in front (#200039344). The one place that holds
// the screen wake lock, so turning the screen off at night (feature 22) can stop it here.
// The browser lets the lock go whenever the page is hidden (another app, screen off), and the phone's
// normal timeout applies again; when the monitor is back in front we ask for it again.
type Lock = { released: boolean; release(): Promise<void> };
export type ScreenWakeLock = { request(type: "screen"): Promise<Lock> };

const warn = (error: unknown) => console.warn("Could not keep the screen on:", error);

export function keepScreenOn({
  wakeLock,
  onVisible,
}: {
  wakeLock: ScreenWakeLock | undefined;
  onVisible: (listener: () => void) => () => void;
}): () => void {
  if (!wakeLock) {
    warn(new Error("This browser has no Wake Lock API"));
    return () => {};
  }
  const api = wakeLock;

  let lock: Lock | undefined;
  let asking = false;
  let stopped = false;

  async function ask() {
    if (asking || (lock && !lock.released)) return;
    asking = true;
    try {
      const next = await api.request("screen");
      if (stopped) await next.release();
      else lock = next;
    } catch (error) {
      warn(error);
    } finally {
      asking = false;
    }
  }

  void ask();
  const stopListening = onVisible(() => void ask());

  return () => {
    stopped = true;
    stopListening();
    lock?.release().catch(warn);
  };
}
