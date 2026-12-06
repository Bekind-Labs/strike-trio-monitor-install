// The demo's stage scenes (#200039673, #200039695, #200039707): one Dev's card shown at a stage, with nothing waiting in
// front of it, so a preview shows that stage alone. Split out of demo-source.ts, which picks the scene by ?demo=.
import type { Track } from "./types";

// A demo that opens on one action puts its product's page first (#200039570): the bottom half shows only the
// product on top, and the top half opens on the first.
export const firstOn = (product: string, tracks: Track[]) => [...tracks.filter((t) => t.product === product), ...tracks.filter((t) => t.product !== product)];

// ?demo=starting (#200039673): dex was just READY'd and is Starting, first on APP-B so the R1's big tile shows it; lee's
// start failed three minutes ago. Nothing waits in front of them.
const STARTING_DEMO: Record<string, (now: number) => Partial<Track>> = {
  dex: (now) => ({ stage: "Starting", since: now }),
  lee: (now) => ({ stage: "Start failed", since: now - 3 * 60_000 }),
};
export const startingTracks = (tracks: Track[], now: number) => {
  const shown = tracks.map((track) => (STARTING_DEMO[track.dev] ? { ...track, ...STARTING_DEMO[track.dev](now) } : track));
  return firstOn("APP-B", [...shown.filter((t) => t.dev === "dex"), ...shown.filter((t) => t.dev !== "dex")]);
};

// ?demo=ready-stopped (#200039707): dex's ready stopped at the guard and lee's on npm ci — Ready stopped with the reason
// and no time — dex first on APP-B, so the bottom half names why. Nothing waits in front of them.
const READY_STOPPED_DEMO: Record<string, string> = { dex: "work not on main", lee: "npm ci failed" };
export const readyStoppedTracks = (tracks: Track[]) => {
  const shown = tracks.map((track) => {
    if (!READY_STOPPED_DEMO[track.dev]) return track;
    const stopped: Track = { ...track, stage: "Ready stopped", readyStopped: READY_STOPPED_DEMO[track.dev] };
    delete stopped.since;
    return stopped;
  });
  return firstOn("APP-B", [...shown.filter((t) => t.dev === "dex"), ...shown.filter((t) => t.dev !== "dex")]);
};

// ?demo=road (#200039695): nothing waits anywhere, and APP-B opens on dex, Developing for 12 minutes — so the Flip's
// bottom half shows dex's road ahead. A tap on cy, ivy, lee, mo or nia shows the road at PR, preview and CI.
export const roadTracks = (tracks: Track[], now: number) => {
  const dex = tracks.filter((t) => t.dev === "dex").map((t) => ({ ...t, stage: "Developing", since: now - (12 * 60 + 4) * 1000 }));
  return firstOn("APP-B", [...dex, ...tracks.filter((t) => t.dev !== "dex")]);
};
