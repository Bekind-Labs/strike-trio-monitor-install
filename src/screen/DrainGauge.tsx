import type { CSSProperties, ReactNode } from "react";
import type { CardColour } from "./TrackCard";
import "./DrainGauge.css";

// Drain to confirm (#200039655), shared by the R1 and the Flip — and Accept (#200039656). Two layers of the same
// words: below, the screen's ground with the words gone quiet; above, the Dev's colour with dark words, clipped from
// the top down by level (0 full, 1 drained). The upper copy is hidden from screen readers and from touch, so the
// lower one is the one that is read and pressed.
// children(copy): copy is true for the upper layer — leave ids and handlers off it.
// colour: the Dev's — or reject (#200039728): a Reject drains Cloud 400, not the Dev's colour.
export type DrainColour = CardColour | "reject";
type Props = { level: number; colour: DrainColour; className?: string; children: (copy: boolean) => ReactNode };

export function DrainGauge({ level, colour, className, children }: Props) {
  return (
    <div className={["drain", className].filter(Boolean).join(" ")}>
      <div className="drain-quiet">{children(false)}</div>
      <div className={`drain-colour drain-colour-${colour}`} aria-hidden="true" inert style={{ "--drain": String(level) } as CSSProperties}>
        {children(true)}
      </div>
    </div>
  );
}
