import { useId } from "react";
import type { NextAction, Review } from "../monitor/types";
import { declineTarget, declineTitle } from "./run-command";
import "./ConfirmDecline.css";

// Shown before a decline is submitted from the phone (#200039292): the whole review body, which PR, project and
// Dev it goes to, and Cancel or Submit. Only the body scrolls, so Submit stays in view however long it is.
type Props = { action: NextAction; review: Review; sending: boolean; onCancel: () => void; onSubmit: () => void };

export function ConfirmDecline({ action, review, sending, onCancel, onSubmit }: Props) {
  const titleId = useId();
  return (
    <div className="confirm-run confirm-decline" role="alertdialog" aria-labelledby={titleId}>
      <p id={titleId} className="confirm-run-title">
        {declineTitle(action)}
      </p>
      <p className="confirm-run-target">{declineTarget(action)}</p>
      <div className="actions-scroll review-body" data-testid="review-body">
        {review.body}
      </div>
      <div className="confirm-run-buttons">
        <button className="confirm-run-cancel" type="button" onClick={onCancel} disabled={sending}>
          Cancel
        </button>
        <button className="confirm-run-confirm" type="button" onClick={onSubmit} disabled={sending} data-pressed={sending || undefined}>
          Submit
        </button>
      </div>
    </div>
  );
}
