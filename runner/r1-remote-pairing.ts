// Pairing an R1 for remote use over the cable (#200040229), for the adb watch: while remote access is open, an R1 with
// the panel app that is signed in to Tailscale is opened with a one-time claim address instead of the runner's token,
// and the app trades it for a key of its own (gateway.ts). Each open — once per start-up of the R1, and on Re-pair —
// hands a fresh claim, so an app that lost its key (reinstalled) is paired again; the claim replaces that R1's key only
// once it is used. Between opens, an R1 signed in while plugged in gets a claim on the read that sees it, and a new one
// only once an unclaimed one has expired. An R1 that holds its key but cannot claim now gets the panel's plain address —
// the app adds its key itself. The token goes only to an R1 with neither. Addresses come back unquoted; none is logged.
// An R1 whose app came before claims (appClaims false, R1_APP_FIRST_CLAIMING) is never handed one: it is opened with the
// token, as before #229, so it keeps working on the cable until its app is updated.
import { CLAIM_TTL_MS } from "./device-keys.ts";
import type { RemotePairing } from "./remote-access.ts";

export type R1Pairing = {
  // A claim may be handed now: whether the R1 is signed in decides its first address, so it is read before.
  claimable(): boolean;
  // The address the R1 with the app is opened with.
  addressFor(serial: string): string;
  // A claim address to hand an R1 that holds no key yet, now, or null.
  claimDue(serial: string): string | null;
};

type Options = { remotePairing?: RemotePairing; signedIn: (serial: string) => boolean; appClaims: (serial: string) => boolean; port: number; token: () => string; now: () => number };

export function createR1Pairing({ remotePairing, signedIn, appClaims, port, token, now }: Options): R1Pairing {
  // When each R1 was last handed a claim address.
  const handedAt = new Map<string, number>();
  const claimable = () => remotePairing !== undefined && remotePairing.open();

  function hand(serial: string): string | null {
    const claim = claimable() && appClaims(serial) && signedIn(serial) ? remotePairing!.claimAddress(serial) : null;
    if (claim !== null) handedAt.set(serial, now());
    return claim;
  }

  return {
    claimable,
    addressFor(serial) {
      const claim = hand(serial);
      if (claim !== null) return claim;
      return appClaims(serial) && remotePairing?.holds(serial) ? `http://localhost:${port}/` : `http://localhost:${port}/#pair=${token()}`;
    },
    claimDue(serial) {
      if (remotePairing?.holds(serial)) return null;
      const last = handedAt.get(serial);
      return last !== undefined && now() - last < CLAIM_TTL_MS ? null : hand(serial);
    },
  };
}
