// ?demo=changes (#200039572 preview feedback, PM 2026-12-06): the Netlify demo sends its data once and never changes,
// so this scene plays the panel's changes once, so the preview shows each move by eye. APP-A opens with nothing
// waiting, ada big. Then ada's next action arrives, hal moves from Developing to Pushed, and bo stops for a permission.
// After that nothing changes, so a still panel can be checked on the same page. Reload to replay. Split out of
// demo-source.ts, which picks the scene by ?demo=.
import type { MonitorState, NextAction, Stop, Track } from "./types";
import { firstOn } from "./demo-stages";

// The gap between the scene's changes: demo data, not a motion token.
export const CHANGES_GAP_MS = 3000;

const BO_STORY = { number: 1204, title: "Revoke an invite link" };
const startOf = (tracks: Track[]): Track[] =>
  firstOn("APP-A", tracks).map((track) => {
    if (track.dev === "hal") {
      // Developing has no time of its own on the card.
      const developing: Track = { ...track, stage: "Developing" };
      delete developing.since;
      return developing;
    }
    if (track.dev === "bo") return { ...track, stage: "Developing", story: BO_STORY };
    return track;
  });

// What the scene has given, one step after another: the start and its three changes, each said whole.
type Scene = Pick<MonitorState, "tracks" | "nextActions" | "stops">;

export function changesScenes(tracks: Track[], now: number): Scene[] {
  const at = (step: number) => now + step * CHANGES_GAP_MS;
  // No preview to open first, so ada's button sends as soon as it is in place.
  const prForAda: NextAction = { id: "ada-changes", product: "APP-A", dev: "ada", story: 1201, pr: null, text: "Preview passed — open a PR", createdAt: at(1), kind: "say", say: "PR해" };
  const boStops: Stop = { product: "APP-A", dev: "bo", kind: "permission", since: at(3), tool: "Bash", id: "demo-bo-changes", request: { kind: "run", command: "npm test" }, answerable: true };
  const start = startOf(tracks);
  const halPushed = start.map((track) => (track.dev === "hal" ? { ...track, stage: "Pushed", since: at(2) } : track));
  return [
    { tracks: start, nextActions: [], stops: [] },
    { tracks: start, nextActions: [prForAda], stops: [] },
    { tracks: halPushed, nextActions: [prForAda], stops: [] },
    { tracks: halPushed, nextActions: [prForAda], stops: [boStops] },
  ];
}

// Gives the start at once and each change a gap after the last; the returned function lets it go.
export function playChanges(tracks: Track[], now: number, give: (scene: Scene) => void): () => void {
  const [start, ...changes] = changesScenes(tracks, now);
  give(start);
  const timers = changes.map((scene, step) => setTimeout(() => give(scene), (step + 1) * CHANGES_GAP_MS));
  return () => timers.forEach(clearTimeout);
}
