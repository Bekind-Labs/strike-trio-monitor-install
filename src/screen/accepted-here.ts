import { useCallback, useState } from "react";
import type { Track } from "../monitor/types";
import { STAGE_ACCEPTED } from "../monitor/wire";
import type { AcceptStory } from "./use-accept";

const keyOf = (product: string, dev: string, story: number) => JSON.stringify([product, dev, story]);

// A track as accepted (preview feedback on #200039656): every place that shows its stage says Accepted, counting from
// the Accept, and it no longer says acceptance was opened.
function asAccepted(track: Track, at: number): Track {
  const accepted: Track = { ...track, stage: STAGE_ACCEPTED, since: at, accepted: true };
  delete accepted.acceptanceOpened;
  return accepted;
}

// The Accepts made on this panel (#200039656), shown at once on every track — before the runner's next poll says so,
// and on the demo, which has no runner. What the runner says wins once it says accepted.
// acceptStory: the source's, which notes each Accept the Mac took.
export function useAcceptedHere(onAccept: AcceptStory | undefined, now: () => number) {
  const [accepted, setAccepted] = useState<ReadonlyMap<string, number>>(new Map());
  const acceptStory = useCallback<AcceptStory>(
    async (product, dev, story, report) => {
      const reply = report === undefined ? await onAccept!(product, dev, story) : await onAccept!(product, dev, story, report);
      if (reply.ok) setAccepted((before) => new Map(before).set(keyOf(product, dev, story), now()));
      return reply;
    },
    [onAccept, now],
  );
  const withAccepted = (tracks: Track[]): Track[] =>
    tracks.map((track) => {
      const at = track.story && !track.accepted ? accepted.get(keyOf(track.product, track.dev, track.story.number)) : undefined;
      return at === undefined ? track : asAccepted(track, at);
    });
  return { withAccepted, acceptStory: onAccept ? acceptStory : undefined };
}
