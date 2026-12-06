import { useState } from "react";
import type { Track } from "../monitor/types";
import { productsOf } from "./product-waits";

// The product the top half shows (#200039570): the first until the PM swipes or taps a product's line. A product
// that is gone gives way to the first.
export function useShownProduct(tracks: Track[]) {
  const [chosen, setChosen] = useState<string | null>(null);
  const products = productsOf(tracks);
  const shown = chosen !== null && products.includes(chosen) ? chosen : (products[0] ?? "");
  return { products, shown, show: setChosen };
}
