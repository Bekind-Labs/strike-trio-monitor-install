import "./DemoMark.css";

// A page showing demo data says so (#200039691) — the preview, acceptance and production on Netlify — so it is never
// mistaken for the real panel. Quiet, in the header line's corner, on the Flip and the R1; the runner's panel never has it.
export function DemoMark() {
  return <span className="demo-mark">DEMO DATA</span>;
}
