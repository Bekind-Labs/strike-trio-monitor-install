import { useRef, type CSSProperties, type ReactNode } from "react";
import { useWater, type Flow } from "../animate/use-water";
import type { CardColour } from "./TrackCard";
import "./DrainGauge.css";

// Drain to confirm (#200039655), shared by the R1 and the Flip — and Accept (#200039656). Two layers of the same
// words: below, the screen's ground with the words gone quiet; above, the Dev's colour with dark words, clipped from
// the top down by level (0 full, 1 drained). The upper copy is hidden from screen readers and from touch, so the
// lower one is the one that is read and pressed.
// children(copy): copy is true for the upper layer — leave ids and handlers off it.
// colour: the Dev's — or reject (#200039728): a Reject drains Cloud 400, not the Dev's colour.
export type DrainColour = CardColour | "reject";
// water (#200039983): on the R1 the colour is water — its surface rocks with each notch and calms back (useWater). Left
// out, the colour is cut straight, as on the Flip and with reduced motion.
type Props = { level: number; colour: DrainColour; className?: string; water?: Flow; children: (copy: boolean) => ReactNode };

export function DrainGauge({ level, colour, className, water, children }: Props) {
  const colourRef = useRef<HTMLDivElement>(null);
  useWater(colourRef, water);
  return (
    <div className={["drain", className].filter(Boolean).join(" ")}>
      <div className="drain-quiet">{children(false)}</div>
      <div ref={colourRef} className={`drain-colour drain-colour-${colour}`} aria-hidden="true" inert style={{ "--drain": String(level) } as CSSProperties}>
        {children(true)}
      </div>
    </div>
  );
}
