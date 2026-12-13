import type { Stop, StopOption, StopQuestion } from "../monitor/types";
import type { ActionResponse } from "../monitor/wire";
import { pickedText } from "./run-command";
import { useStopAnswer } from "./use-stop-answer";

// A Dev's question on the phone (#200039297), answered from here (#200039396): one button per option, each with its
// description. The PM session's pick is filled with the Dev's colour and chipped PM'S PICK, its reason under the
// options as "PM: <reason>" (#200039696).
// A press goes at once — the PM sees the question, every option and the pick. Every option is disabled while an answer is on its way, so a double tap sends once.
// Only a question the Mac says the phone can answer (one question, single choice, a hook waiting) gets buttons, and
// there is no free text ("Other"). Anything else lists the options and leaves the answer to the Dev's terminal.
// The phone can answer a question only when the Mac says so, it is one question, and there is a Mac to send it to
// (#200039396) — on the Flip and on the R1 (#200040058).
export const onlyQuestion = (stop: Stop): StopQuestion | undefined => (stop.questions?.length === 1 ? stop.questions[0] : undefined);
export const canPickOn = (stop: Stop, onPick: unknown): boolean =>
  stop.answerable === true && onlyQuestion(stop) !== undefined && stop.id !== undefined && onPick !== undefined;

type Props = {
  stop: Stop;
  onPick?: (id: string, option: number) => Promise<ActionResponse>;
  onAnswered: (note: string) => void;
  now: () => number;
};

// The label row: the option's label, and the PM'S PICK chip at its right on the PM session's pick (#200039696).
function OptionText({ option, picked }: { option: StopOption; picked: boolean }) {
  return (
    <>
      <span className="stop-option-row">
        <span className="stop-option-label">{option.label}</span>
        {picked && <span className="stop-option-pick">PM's pick</span>}
      </span>
      {option.description && <span className="stop-option-description">{option.description}</span>}
    </>
  );
}

export function QuestionAnswer({ stop, onPick, onAnswered, now }: Props) {
  const { sending, refusal, send } = useStopAnswer(stop, onAnswered);
  const questions = stop.questions ?? [];
  const only = onlyQuestion(stop);
  const canPick = canPickOn(stop, onPick);
  const picked = only && stop.pick ? only.options[stop.pick.option] : undefined;

  function pick(option: number) {
    if (canPick && only && onPick) void send(() => onPick(stop.id!, option), pickedText(stop, only.options[option].label, now()));
  }

  return (
    <>
      {/* Only the question and its options scroll, between who asks and the PM's pick (#200039400). */}
      <div className="actions-scroll">
        {questions.length === 0 && <p className="stop-why">See {stop.dev}'s terminal for the question</p>}
        {questions.map((q, i) => (
          <div className="stop-question" key={i}>
            <p className="stop-title">{q.question}</p>
            {canPick ? (
              <div className="stop-options">
                {q.options.map((option, j) => (
                  <button
                    key={j}
                    type="button"
                    className={stop.pick?.option === j ? "stop-option stop-option-picked" : "stop-option"}
                    disabled={sending}
                    onClick={() => pick(j)}
                  >
                    <OptionText option={option} picked={stop.pick?.option === j} />
                  </button>
                ))}
              </div>
            ) : (
              q.options.length > 0 && (
                <ul className="stop-options">
                  {q.options.map((option, j) => (
                    <li key={j} className="stop-option">
                      <OptionText option={option} picked={false} />
                    </li>
                  ))}
                </ul>
              )
            )}
          </div>
        ))}
      </div>
      {/* The pick is the filled option; its reason sits under the options (#200039696). */}
      {picked ? (
        stop.pick?.reason && <p className="stop-advice">PM: {stop.pick.reason}</p>
      ) : (
        // The PM session reads the stop itself when told "확인" (#200039299): the phone only says where to ask.
        <p className="stop-hint">Say “확인” in PM session for advice</p>
      )}
      {!canPick && questions.length > 0 && <p className="stop-hint">Answer it in {stop.dev}'s terminal</p>}
      {refusal && (
        <p className="next-action-refused" role="alert">
          {refusal}
        </p>
      )}
    </>
  );
}
