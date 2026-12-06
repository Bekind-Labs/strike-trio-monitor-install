// The runner opens the monitor on the phone with the pairing token after "#" (runner/adb-watch.ts):
// the part after "#" never leaves the phone, so the token is not in any request line or log.
// It is kept in the page's storage and wiped from the address bar straight away.
export type PairingPlace = {
  url(): string;
  replaceUrl(next: string): void;
  storage: { getItem(key: string): string | null; setItem(key: string, value: string): void };
};

const KEY = "strike-trio-monitor.pairing-token";

export function takePairingToken(at: PairingPlace): string | null {
  const url = new URL(at.url());
  const fresh = new URLSearchParams(url.hash.slice(1)).get("pair");
  if (fresh) {
    at.storage.setItem(KEY, fresh);
    url.hash = "";
    at.replaceUrl(url.pathname + url.search);
  }
  return fresh || at.storage.getItem(KEY);
}
