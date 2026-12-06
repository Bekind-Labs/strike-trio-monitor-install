import type { NextAction, Stop } from "../monitor/types";
import { isMerge } from "./run-command";

// A Dev that stopped with a message is answered by the PM session's next action for it (#200039730): its button shows
// under the message, whenever the PM session left it. Only a message stop — a permission prompt and a question keep
// their own answers — and never a merge, which is held on its own drain card.
export const answersMessageStop = (stop: Stop | undefined, action: NextAction | undefined): action is NextAction =>
  stop?.kind === "message" && action !== undefined && !isMerge(action);
