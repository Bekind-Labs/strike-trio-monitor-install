import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { Track } from "../monitor/types";
import { themeOfProduct } from "../monitor/dev-colors";
import { buzz } from "../design/haptics";
import { waitsIn, type Waits } from "./product-waits";
import "./ProductPages.css";

// What a product's dot says (#200039751, canvas "On MON — FBK PM not listening"): the page I'm on is filled in
// Cloud 100 and says nothing more — its own waits are on its cards. Another product that needs me — a stopped Dev,
// its PM session not listening or a next action — is ringed Peach 700, and its label says which.
function dotOf(product: string, current: boolean, waits: Waits) {
  const its = waitsIn(product, waits);
  const words = current
    ? ["shown"]
    : [its.stops.length > 0 && "Dev stopped", its.notListening.length > 0 && "PM not listening", its.nextActions.length > 0 && "Next action waiting"].filter(Boolean);
  const waiting = !current && words.length > 0;
  const classes = ["page-dot", current && "page-dot-current", waiting && "page-dot-waiting"];
  return { className: classes.filter(Boolean).join(" "), label: [product, ...words].join(", ") };
}

// The page a row of full-width pages has scrolled to, or null before it is laid out.
function pageOf(row: HTMLElement): number | null {
  return row.clientWidth === 0 ? null : Math.round(row.scrollLeft / row.clientWidth);
}

// header: what follows the product's name in its page's header line (#200039573) — its warnings and the Mac's status.
type Props = {
  tracks: Track[];
  products: string[];
  shown: string;
  onShow: (product: string) => void;
  waits: Waits;
  header: (product: string) => ReactNode;
  card: (track: Track) => ReactNode;
};

// One product per page in the top half (#200039449). The pages sit side by side in a scroll-snapping row, so a
// swipe is the browser's own scroll — no gesture code. The page shown is read from where the row has scrolled to
// and handed up (onShow), so the bottom half can follow it (#200039570). The row is scrolled only when shown names
// another page than the one it rests on — the PM tapped a product's dot (#200039751); nothing else changes shown, so
// the top half never moves to another product by itself (Heewon, 2026-12-03).
export function ProductPages({ tracks, products, shown, onShow, waits, header, card }: Props) {
  const row = useRef<HTMLDivElement>(null);
  const single = products.length <= 1;
  const index = Math.max(0, products.indexOf(shown));

  // The page the row last came to rest on: a tick when a swipe snaps onto another one (#200039653), once per page.
  // A scroll this component makes itself moves it first, so only the finger's swipe ticks.
  const rested = useRef(index);

  useLayoutEffect(() => {
    const el = row.current;
    const at = el ? pageOf(el) : null;
    if (!el || at === null || at === index) return;
    rested.current = index;
    el.scrollTo?.({ left: index * el.clientWidth });
  }, [index]);

  const onScroll = (event: React.UIEvent<HTMLElement>) => {
    const page = pageOf(event.currentTarget);
    if (page === null) return;
    const product = products[Math.min(page, products.length - 1)];
    if (product !== undefined && product !== shown) onShow(product);
  };

  const onScrollEnd = (event: React.UIEvent<HTMLElement>) => {
    const page = pageOf(event.currentTarget);
    if (page === null || page === rested.current) return;
    rested.current = page;
    buzz("tick");
  };

  return (
    <>
      <div ref={row} className={`product-pages${single ? " product-pages-single" : ""}`} onScroll={onScroll} onScrollEnd={onScrollEnd}>
        {products.map((product) => (
          // Each page in its own project's theme (#200039762): the cards on it fill their slots from it.
          <div key={product} className="product-page" role="group" aria-label={product} data-theme={themeOfProduct(tracks, product)}>
            <header className="product-header">
              <h2 className="product-name">{product}</h2>
              {header(product)}
            </header>
            <ul className="track-list">{tracks.filter((t) => t.product === product).map(card)}</ul>
          </div>
        ))}
      </div>
      {!single && (
        <ol className="page-dots" aria-label="Products">
          {products.map((product, i) => {
            const { className, label } = dotOf(product, i === index, waits);
            return (
              <li key={product}>
                <button type="button" className={className} aria-label={label} aria-current={i === index ? "true" : undefined} data-product={product} onClick={() => onShow(product)} />
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
