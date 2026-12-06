import type { Stop, Track } from "../../monitor/types";
import { acceptWaitsOf, reportWaitOf, type AcceptWait } from "../accept-waits";
import { devOf } from "../dev-key";
import { useAccept, useReject, type AcceptStory, type RejectStory } from "../use-accept";
import { useDrainCard } from "./use-drain-card";

const acceptKey = (wait: AcceptWait) => `${devOf(wait)}/${wait.story}`;

// Accept from the panel on the R1 (#200039656): the stories on acceptance, and the same drain card as a merge for the
// ones ready to accept. Once accepted, the tracks say so (accepted-here.ts). A report-only Chore's report (#200039700)
// is drained the same way, from its message stop.
// Reject (#200039728): a story on acceptance — never a Chore's report — drained from its own card, in Cloud 400.
export function useR1Accept(tracks: Track[], stops: Stop[], onAccept: AcceptStory | undefined, onReject: RejectStory | undefined) {
  const reports = stops.flatMap((stop) => reportWaitOf(stop) ?? []);
  const waits = [...reports, ...acceptWaitsOf(tracks)];
  const { run, accept } = useAccept(onAccept);
  const card = useDrainCard(
    waits.filter((wait) => wait.state === "ready"),
    acceptKey,
    accept,
  );
  const rejecting = useReject(onReject);
  const rejectCard = useDrainCard(
    waits.filter((wait) => wait.state === "ready" && !wait.report),
    acceptKey,
    rejecting.reject,
  );
  return { waits, run, card, rejectRun: rejecting.run, rejectCard };
}
