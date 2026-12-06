import { useId } from "react";
import type { NextAction } from "../monitor/types";
import { confirmNote, confirmTitle } from "./run-command";

// Asked before ready runs on the Mac (#200039291, #200039293): resetting a worktree stays the PM's own decision. A
// merge is held instead (HoldToDrain, #200039655).
// Who it is for is the card's label above it, said once (#200039659).
type Props = { action: NextAction; sending: boolean; onCancel: () => void; onConfirm: () => void };

export function ConfirmRun({ action, sending, onCancel, onConfirm }: Props) {
  const titleId = useId();
  return (
    <div className="confirm-run" role="alertdialog" aria-labelledby={titleId}>
      <p id={titleId} className="confirm-run-title">
        {confirmTitle(action)}
      </p>
      <p className="confirm-run-note">{confirmNote(action)}</p>
      <div className="confirm-run-buttons">
        <button className="confirm-run-cancel" type="button" onClick={onCancel} disabled={sending}>
          Cancel
        </button>
        <button className="confirm-run-confirm" type="button" onClick={onConfirm} disabled={sending} data-pressed={sending || undefined}>
          Confirm
        </button>
      </div>
    </div>
  );
}
