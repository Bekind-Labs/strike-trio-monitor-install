// The runner's own sentences about projects' monitor files (#200039761), shared by the steps and the everyday page.
// product names come in escaped.
import { listOf } from "./html.ts";

export const outOfDateSentence = (product: string) =>
  `${product}’s monitor files are older than this runner needs, so a stop may be missed. Say “모니터 연결” in ${product}’s PM session.`;

export const cannotTellSentence = (products: string[]) =>
  `The runner cannot tell whether the monitor files of ${listOf(products)} are current — no Strike Trio version in their CLAUDE.md or strike-trio.json.`;
