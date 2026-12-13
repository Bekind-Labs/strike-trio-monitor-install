import type { NextAction, Stop } from "../monitor/types";

// A Dev that stopped with a message is answered by the PM session's next action for it (#200039730): its button shows
// under the message, whenever the PM session left it. Only a message stop — a permission prompt and a question keep
// their own answers. A merge too (#200039950): a Dev that opened a PR ends its turn with the PR report, and the merge
// left for it shows its button there — still held on its own drain card, as without a stop.
export const answersMessageStop = (stop: Stop | undefined, action: NextAction | undefined): action is NextAction =>
  stop?.kind === "message" && action !== undefined;
