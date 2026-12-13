import { useState } from "react";
import type { Stop, Track } from "../../monitor/types";
import type { ActionResponse } from "../../monitor/wire";
import { canPickOn } from "../QuestionAnswer";
import { cardColourOf } from "../TrackCard";
import { useStopAnswer } from "../use-stop-answer";
import { StopLines } from "./StopLines";
import { tapped } from "./tapped";

// A question's options (#200039698, R1Ask), in the other Devs' tiles' place: 64-px bars, the PM session's pick filled
// with the Dev's colour and marked PM'S PICK, the others on Cloud 800. A tap answers at once with that option, as the
// Flip's options do (#200040058) — only when the phone can answer this question (canPickOn); otherwise they are only
// shown and the bar says to answer in the Dev's terminal. One answer at a time, so a double tap sends once; a refusal
// is said above the options, and an answer the Mac already took is said as the Flip says it.
type OptionsProps = { track: Track; stop: Stop; onPick?: (id: string, option: number) => Promise<ActionResponse> };

export function QuestionOptions({ track, stop, onPick }: OptionsProps) {
  const [note, setNote] = useState<string | null>(null);
  const { sending, refusal, send } = useStopAnswer(stop, setNote);
  const options = stop.questions?.[0]?.options ?? [];
  if (options.length === 0) return null;
  const canPick = canPickOn(stop, onPick);
  const pick = (option: number) => void send(() => onPick!(stop.id!, option), "");
  return (
    <>
      <StopLines refusal={refusal} note={note} />
      <ul className="r1-options" aria-label="Options">
        {options.map((option, i) => {
          const picked = stop.pick?.option === i;
          const text = (
            <>
              <span className="r1-option-label">{option.label}</span>
              {picked && <span className="r1-option-pick">PM's pick</span>}
            </>
          );
          return (
            <li key={i} className={picked ? `r1-option r1-option-${cardColourOf(track)}` : "r1-option"}>
              {canPick ? (
                <button type="button" className="r1-option-tap" disabled={sending} onClick={tapped(() => pick(i))}>
                  {text}
                </button>
              ) : (
                text
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
