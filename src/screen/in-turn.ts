import type { Stop } from "../monitor/types";

// Bottom-half priority (#200039294, #200039297): permission prompts, then questions, then Devs that stopped with a
// message (#200039689) — a prompt holds the Dev mid-turn — each oldest first (the runner sends them oldest first).
// The PM taps through them in this order; the R1 shows the first (#200039622).
const ORDER: Stop["kind"][] = ["permission", "question", "message"];
export const inTurn = (stops: Stop[]): Stop[] => ORDER.flatMap((kind) => stops.filter((s) => s.kind === kind));
