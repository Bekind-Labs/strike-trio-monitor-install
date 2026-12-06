import type { NextAction, NotListening, Stop, Track } from "../monitor/types";

// The products in the order their tracks come (#200039449): one page each in the top half.
export function productsOf(tracks: Track[]): string[] {
  return [...new Set(tracks.map((t) => t.product))];
}

// What waits in a product, most urgent first (#200039570): a stopped Dev, then its PM session not listening, then
// its next actions. A stop outranks a next action as on the cards (#200039448).
export type Waits = { stops: Stop[]; notListening: NotListening[]; nextActions: NextAction[] };

export function waitsIn(product: string, waits: Waits): Waits {
  const its = <T extends { product: string }>(items: T[]) => items.filter((item) => item.product === product);
  return { stops: its(waits.stops), notListening: its(waits.notListening), nextActions: its(waits.nextActions) };
}
