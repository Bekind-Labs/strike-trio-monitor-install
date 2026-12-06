import { useId } from "react";
import type { NextAction } from "../../monitor/types";
import { reviewOf } from "../run-command";
import type { CardColour } from "../TrackCard";
import { ASK_WORDS, type AskKind } from "./r1-words";

// After the first tap on a decline (#200039624): the tiles turn into one big tile in the Dev's colour, asking once
// more with the review's first lines (the whole body is on the phone). A merge drains instead (#200039655).
export function AskTile({ action, kind, colour }: { action: NextAction; kind: AskKind; colour: CardColour }) {
  const titleId = useId();
  const what = reviewOf(action)?.body;
  return (
    <section className={`r1-tile r1-tile-${colour} r1-ask`} role="alertdialog" aria-labelledby={titleId}>
      <span className="r1-tile-head">
        <span className="r1-label">{action.dev}</span>
        {action.pr !== null && <span className="r1-label">PR #{action.pr}</span>}
      </span>
      <span id={titleId} className="r1-ask-question">
        {ASK_WORDS[kind].question}
      </span>
      <p className="r1-ask-what">{what}</p>
      <span className="r1-label r1-ask-cancel">Turn the wheel to cancel</span>
    </section>
  );
}
