import gsap from "gsap";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { playDone } from "../animate/done";
import { DONE_SIZE } from "../design/motion";
import type { DrainColour } from "./DrainGauge";
import "./DoneMoment.css";

// The calm done moment once the colour has drained (#200039701, replacing #200039657's), on the R1 and the Flip alike:
// it lies over the drained card (leaving), which fades out as one piece; "MERGED" or "ACCEPTED" fades in, one drop of
// the Dev's colour lands on the check's first point and the check draws out of it, who it was for fades in, and it
// all fades out. onOver: it has played; the panel comes back. It does not hold up the action itself, which runs as it
// starts.
// The drop's and the check's sizes, for DoneMoment.css (motion.ts, #200039694).
const SIZES = { "--done-drop-size": DONE_SIZE.drop, "--done-check-size": DONE_SIZE.check } as CSSProperties;

// mark (#200039728): the check, or for REJECTED a redo arrow drawn out of the drop — "do it again", not a failure.
// Both are one path with pathLength 1; the drop sits on its first point.
export type DoneMark = "check" | "redo";
const MARKS: Record<DoneMark, string> = { check: "M4 12.5l5 5L20 6.5", redo: "M20 12 A8 8 0 1 1 17.66 6.34 M17.66 2.34 L17.66 6.34 L13.66 6.34" };

type Props = {
  word: string;
  who: string;
  colour: DrainColour;
  mark?: DoneMark;
  leaving: RefObject<HTMLElement | null>;
  onOver: () => void;
  // back (#200039697, FlipMerged): counts the seconds left until the panel comes back, after who it was for.
  back?: boolean;
  // backLine (#200039698, R1Merged): the count on a line of its own under who it was for, as the R1 says it.
  backLine?: boolean;
};

// Whole seconds left of the moment, as the line says them: the moment's own length (DONE), no timing of its own.
const secondsLeft = (timeline: gsap.core.Timeline) => Math.max(1, Math.ceil(timeline.duration() - timeline.time()));

function DoneMoment({ word, who, colour, mark = "check", leaving, onOver, back = false, backLine = false }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState<number | null>(null);
  const over = useRef(onOver);
  useLayoutEffect(() => {
    over.current = onOver;
  });

  useLayoutEffect(() => {
    const el = root.current;
    const card = leaving.current;
    if (!el || !card) return;
    const pick = (name: string) => el.querySelector(`.done-moment-${name}`) as Element;
    const timeline = playDone(
      { leaving: card, drop: pick("drop"), word: pick("word"), meta: pick("meta"), who: el.querySelectorAll(".done-moment-who, .done-moment-back-line"), check: el.querySelector(".done-moment-tick path") as Element },
      () => over.current(),
    );
    setLeft(secondsLeft(timeline));
    timeline.eventCallback("onUpdate", () => setLeft(secondsLeft(timeline)));
    // Stopped early (the Mac refused): the card comes back whole, to be held again.
    return () => {
      timeline.kill();
      gsap.set(card, { clearProps: "opacity" });
    };
  }, [leaving]);

  return (
    <div ref={root} className={`done-moment done-moment-${colour}`} style={SIZES} role="status" aria-label={word}>
      <span className="done-moment-word">{word}</span>
      <span className="done-moment-meta">
        <span className={`done-moment-tick-box done-moment-${mark}`}>
          <span className="done-moment-drop" />
          <svg className="done-moment-tick" viewBox="0 0 24 24" aria-hidden="true">
            <path className={mark === "check" ? "done-moment-check" : "done-moment-redo-path"} pathLength={1} d={MARKS[mark]} />
          </svg>
        </span>
        <span className="done-moment-who">
          {who}
          {/* Seen, not announced: a screen reader would read every second. */}
          {back && left !== null && <span className="done-moment-back" aria-hidden="true">{` · Back in ${left} s`}</span>}
        </span>
        {backLine && left !== null && <span className="done-moment-back-line" aria-hidden="true">{`Back to the panel in ${left} s`}</span>}
      </span>
    </div>
  );
}

// The drained card with the done moment over it once playing. The card stays mounted — the same one that was drained,
// so it keeps its drained look — hidden from screen readers and touch while it fades. When playing ends early (the Mac
// refused) the moment goes and the card is back as it was.
type StageProps = Omit<Props, "leaving"> & { playing: boolean; className?: string; children: ReactNode };

export function DoneStage({ playing, className, children, ...moment }: StageProps) {
  const card = useRef<HTMLDivElement>(null);
  return (
    <div className={["done-stage", className].filter(Boolean).join(" ")}>
      <div ref={card} className="done-leaving" aria-hidden={playing || undefined} inert={playing}>
        {children}
      </div>
      {playing && <DoneMoment {...moment} leaving={card} />}
    </div>
  );
}
