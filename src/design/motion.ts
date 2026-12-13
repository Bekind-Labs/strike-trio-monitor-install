// Motion timing lives here only, as named tokens (coding-standards "Design tokens and verify guards"): components
// import these, never raw numbers. Tune them on the devices, here.

// Drain to confirm (#200039655): about 8 wheel notches on the R1, about 2 s held on the Flip. Stop or let go and the
// colour fills back from empty in about 0.3 s — letting go is a cancel, so it does not linger (Heewon, Flip preview
// 2026-12-05). The wheel may pause this long between notches before it counts as stopped — long enough to lift a
// finger for the next swipe (#200039668: 16 notches and a 300 ms pause took almost ten swipes on the real R1). The
// Flip's release does not wait it. The gauge moves one frame at a time.
export const DRAIN_NOTCHES = 8;
export const DRAIN_HOLD_MS = 2000;
export const DRAIN_REFILL_MS = 300;
export const DRAIN_PAUSE_MS = 1000;
export const DRAIN_FRAME_MS = 16;

// Curves more than one motion shares, as CSS cubic-béziers. Motions name them here rather than copying the points.
export const EASE = {
  // cubic-bezier(0.22, 1, 0.36, 1): quick to arrive, no overshoot.
  arrive: [0.22, 1, 0.36, 1],
} as const;

// The done moment once the colour has drained (#200039701, replacing #200039657's), from the canvas's FlipDoneCalm and
// R1DoneCalm boards (Heewon 2026-12-05, "Yes, go with calm"): about 2.65 s, nothing bounces. The drained card fades
// out as one piece; the word fades in from 92% to full size; one drop of the Dev's colour grows on the check's first
// point and gathers into it as the check draws out of it; who it was for fades in; 1.5 s to read; everything fades
// out. Seconds from the moment the colour is gone, as GSAP takes them. Eases are the boards' own CSS cubic-béziers.
export const DONE = {
  card: { at: 0, out: 0.25 },
  word: { at: 0.2, in: 0.35, fromScale: 0.92 },
  drop: { at: 0.45, grow: 0.15, gather: 0.15, gatherTo: 0.25, gone: 0.05 },
  check: { at: 0.6, draw: 0.3 },
  who: { at: 0.65, in: 0.25 },
  away: { at: 2.4, out: 0.25 },
  // Reduced motion: the card fades out, the word fades in, stays, and fades out — nothing moves.
  fade: { out: 0.2, in: 0.2, read: 1.5, away: 0.2 },
  ease: {
    arrive: EASE.arrive,
    // CSS "ease": cubic-bezier(0.25, 0.1, 0.25, 1).
    fade: [0.25, 0.1, 0.25, 1],
  },
} as const;

// The wheel glides (#200039672): a notch moves where the colour is going at once; what is drawn follows it as a
// spring, about 0.4 s to settle, sloshing about 13% of a share past it as it arrives (ζ ≈ 0.5). 0.13 s looked like a
// jump on the R1 (Heewon, preview 2026-12-05). stiffness and damping per second; maxSlosh is how far past a share it
// may slosh, as a part of that share.
export const DRAIN_GLIDE = { settleMs: 400, stiffness: 400, damping: 20, maxSlosh: 0.2 } as const;

// The R1's drain card is water (#200039983), from the canvas's R1LiquidSlosh board (Heewon 2026-12-09: B, slosh). The
// level still glides as DRAIN_GLIDE; on top of it the surface is a row of points joined by springs (stiffness, spread to
// their neighbours, damping, per second, px), and the whole surface tilts as one (slosh: Hz and damping ratio). A notch
// kicks the points beside the middle — alternate sides, ripple — and tilts the surface (sloshKick); a refill tilts it
// refillSlosh times as hard, kicking both ends. While the water moves its brim sinks just enough for the crests to show,
// at most brimPx below the top edge, and rises back as it calms (brimSpring). Drained, the surface sits sinkPx below the
// bottom so its crests leave with it. still: below these the water is at rest and no frame is drawn.
// refill (PM preview feedback): stopped, the water fills back as a spring, per second — rising gradually and slowing
// as it nears the top — not in DRAIN_REFILL_MS, which the Flip and reduced motion keep. 70 still read as too fast on
// 1ab1856; 30 takes about a second. damping stays at or above critical (2√stiffness ≈ 11), so it never passes the top.
export const WATER = {
  points: 29,
  stiffness: 18,
  spread: 260,
  damping: 1.3,
  sloshHz: 1.05,
  sloshDamping: 0.16,
  notchKick: 70,
  notchAt: 0.18,
  notchWidth: 0.12,
  sloshKick: 0.55,
  refillSlosh: 2.2,
  refillKick: 0.8,
  refillAt: 0.35,
  refillWidth: 0.15,
  brimPx: 28,
  brimReach: 1.15,
  brimSpring: { stiffness: 90, damping: 16 },
  sinkPx: 24,
  stepSeconds: 1 / 240,
  maxFrameSeconds: 0.05,
  still: { px: 0.5, pxPerSecond: 4 },
  refill: { stiffness: 30, damping: 12 },
} as const;

// The R1 in the hand (#200039984): its motion sensor (devicemotion, about 60 a second in the panel's WebView) leans the
// water's surface to stay level with the world and swings it on a sideways jolt, as the R1LiquidSlosh board's drag does.
// deadZoneDeg: a roll smaller than this is the desk — level, so the sensor's noise never starts the water (flat on the
// desk the R1 reads about 1.2°). clampDeg: the most the surface leans. holdDeg: while held, a roll that moves less than
// this leaves the surface where it is, so a still hand draws no frames. jolt: how hard a sideways push (m/s², over the
// reading's interval) swings the surface, per second — 0.4 moved it only 4–9px on the real R1 for pushes of 2–9 m/s²
// (2026-12-09), as the push and the stop nearly cancel; joltDeadZone: a push smaller than this is noise, m/s².
export const WATER_TILT = { deadZoneDeg: 3, clampDeg: 35, holdDeg: 1, jolt: 1.6, joltDeadZone: 0.4 } as const;

// The big tile slides between Devs with the wheel (#200039672): the tile shown goes out the way the wheel turns —
// down, it goes up — and the next one comes in behind it, the whole height of the tile. A notch before it ends cuts it
// short: the slide starts again from where the tile is, toward the last Dev. It eases into place on the arriving curve
// (#200039990: 0.2 s on power2.out stopped dead — Heewon, R1 acceptance 2026-12-09), no longer than 0.32 s so fast
// notches keep up. Seconds and a cubic-bézier.
export const TILE_SLIDE = { duration: 0.28, travel: 100, ease: EASE.arrive } as const;

// The progress mark beside "Running on the Mac…" after READY (#200039685): one turn of the small ring, steady and
// unhurried. Reduced motion holds it still (MonitorScreen.css).
export const PROGRESS_TURN_MS = 900;

// The done moment's drop and check (#200039701), sizes that belong to the animation, not the design sheet (#200039694):
// a 12px drop of the Dev's colour on the first point of the 24px check. DoneMoment sets them on its root for its CSS.
export const DONE_SIZE = { drop: "0.75rem", check: "1.5rem" } as const;

// The bottom half hands over on a swipe (#200039571), starting from Panorama's OFFICE_CHANGE and tuned by eye on the
// Flip: the shown product's parts slide down and out one after another (leave), a short pause, the next product's
// parts slide down from above into place one after another (settle). stagger is the gap between parts, spread the
// most it may add up to on one side, so many parts still end within the AC's 0.8 s. Seconds, px and GSAP eases.
// Reduced motion only crossfades.
export const HAND_OVER = {
  leave: 0.15,
  pause: 0.05,
  settle: 0.4,
  stagger: 0.03,
  spread: 0.09,
  travel: 32,
  ease: { leave: "power2.in", settle: "power3.out" },
  fade: { out: 0.1, in: 0.15 },
} as const;

// The stop ring pulses once when a Dev stops while I watch (#200039572): the Peach line swells inward from the card's
// edge and settles back to the ring, once — the sound already marks the stop. Seconds; reach is how far in it swells.
export const STOP_PULSE = { duration: 0.6, reach: "0.5rem" } as const;

// The small changes are CSS (#200039572), timed by the hand-over's numbers: the stage chip's text fades in as an
// arriving part does under reduced motion, the bar's next step fills in as long as a part takes to settle, and both
// ease as the done moment arrives. The screen sets these on its root for its stylesheets.
const cubicBezier = (points: readonly number[]) => `cubic-bezier(${points.join(", ")})`;
export const CHANGE_VARS = {
  "--motion-change-in": `${HAND_OVER.fade.in}s`,
  "--motion-step-fill": `${HAND_OVER.settle}s`,
  "--motion-stop-pulse": `${STOP_PULSE.duration}s`,
  "--motion-arrive-ease": cubicBezier(DONE.ease.arrive),
  "--stop-pulse-reach": STOP_PULSE.reach,
} as const;
