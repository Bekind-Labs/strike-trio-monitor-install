// Which product the bottom half shows while it hands over on a swipe (#200039571). The old product stays until its
// parts have left; then the newest one shown arrives — a product passed over on a quick swipe never does. A swipe on
// while parts arrive sends them away again. The first product shown is just there: nothing hands over from nothing.
export type HandOver = { showing: string; target: string; phase: "still" | "leaving" | "arriving" };
export type HandOverEvent = { type: "shown"; product: string } | { type: "left" } | { type: "arrived" };

export const handOverStart = (product: string): HandOver => ({ showing: product, target: product, phase: "still" });

export function handOver(state: HandOver, event: HandOverEvent): HandOver {
  switch (event.type) {
    case "shown":
      if (state.showing === "") return handOverStart(event.product);
      if (state.phase === "still" && event.product === state.showing) return state;
      return { ...state, target: event.product, phase: "leaving" };
    case "left":
      return state.phase === "leaving" ? { showing: state.target, target: state.target, phase: "arriving" } : state;
    case "arrived":
      return state.phase === "arriving" ? handOverStart(state.showing) : state;
  }
}
