// The setup page's one stylesheet: the phone app's tokens, inlined — colors and sizes have one home
// (src/design/tokens.test.ts guards this page too) — then both pages (.setup): the everyday page and the first-time steps.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const TOKENS_CSS = readFileSync(join(import.meta.dirname, "..", "..", "src", "design", "tokens.css"), "utf8");

// Colour roles on the everyday page (#200039961): Mint done · Ocean act · Cloud 500 notice · Peach 700 needs you.
export const STYLE = `<style>${TOKENS_CSS}
  body.setup {
    font-family: var(--font-family); line-height: var(--line-height-body); background: var(--color-bg);
    margin: var(--space-xl) auto; padding: 0 var(--space-l) var(--setup-group-gap);
    max-width: var(--setup-width); color: var(--color-text-secondary);
    font-size: var(--font-size-body); font-weight: var(--font-weight-body);
  }
  .setup p { margin: 0; }
  /* Korean words ("모니터 연결") break between words, never inside one. */
  .setup { word-break: keep-all; }
  .setup code { font-family: var(--font-family-code); }
  .setup .label {
    font-size: var(--font-size-label); font-weight: var(--font-weight-strong); letter-spacing: var(--letter-spacing-label);
    line-height: var(--line-height); color: var(--color-text-tertiary);
  }
  .setup .done { color: var(--color-mint); }
  .setup .act { color: var(--color-ocean); }
  .setup .needs-you { color: var(--color-alert); }
  .setup .chip {
    font-size: var(--font-size-label); font-weight: var(--font-weight-strong); letter-spacing: var(--letter-spacing-label);
    line-height: var(--line-height); white-space: nowrap;
    color: var(--color-bg); background: var(--color-text-tertiary);
    border-radius: var(--radius-pill); padding: var(--space-xs) var(--space-s);
  }
  .setup .note { line-height: var(--line-height-body); color: var(--color-text-tertiary); }
  /* The demo mark on a preview's setup page (#200040115): the panel's quiet Cloud label (src/screen/DemoMark.css),
     in the corner of the top line, kept apart from the RUNNING line beside it (#200040117). */
  .setup .demo-mark {
    float: right; white-space: nowrap; margin-left: var(--space-s);
    font-size: var(--font-size-label); font-weight: var(--font-weight-strong); letter-spacing: var(--letter-spacing-label);
    padding: var(--space-xs) var(--space-s);
    border: var(--border-width-outline) solid var(--color-quiet); border-radius: var(--radius-pill);
    color: var(--color-text-tertiary);
  }

  /* The everyday page's top line (#200040117): the page's name, the commit that runs on the right — under it when narrow. */
  .setup .top-line { display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: var(--space-l); }
  .setup .running { white-space: nowrap; }

  .setup .headline { display: flex; flex-direction: column; gap: var(--space-m); margin-top: var(--setup-project-gap); }
  .setup .headline .label { display: inline-flex; align-items: center; gap: var(--space-s); }
  .setup .mark-icon {
    width: var(--space-l); height: var(--space-l); fill: none; stroke: currentColor;
    stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round;
  }
  .setup h1 {
    margin: 0; font-size: var(--font-size-notice); font-weight: var(--font-weight-heavy);
    letter-spacing: var(--letter-spacing-tight); line-height: var(--line-height);
  }
  .setup .headline p { color: var(--color-text-tertiary); }
  .setup .notices { margin: var(--space-xl) 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: var(--space-l); }
  .setup .notices li { display: flex; gap: var(--space-l); align-items: baseline; }
  .setup .notice-label { width: var(--setup-label-column); flex: none; }
  .setup .notice-text { max-width: var(--setup-line-width); }

  .setup .group { margin-top: var(--setup-group-gap); }
  .setup .row { display: flex; }
  .setup .row-label { width: var(--setup-label-column); flex: none; }
  .setup .columns { flex: 1; min-width: 0; display: flex; gap: var(--setup-column-gap); }
  .setup .column { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-s); }
  .setup .text-button {
    border: 0; background: none; padding: 0; cursor: pointer; margin-top: var(--space-m);
    font-family: inherit; font-size: var(--font-size-label); font-weight: var(--font-weight-strong);
    letter-spacing: var(--letter-spacing-label); color: var(--color-ocean);
    text-decoration: underline; text-underline-offset: var(--space-xs);
  }
  /* Off until it can be pressed — SET PIN and CHANGE PIN until all four digits are in (#200040231). */
  .setup .text-button:disabled { color: var(--color-text-tertiary); cursor: default; }
  .setup .aside { margin-top: var(--space-s); max-width: var(--setup-aside-width); color: var(--color-text-tertiary); }
  .setup .panel-list { margin: var(--space-xs) 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: var(--space-m); }
  .setup .panel { display: flex; flex-direction: column; gap: var(--space-xs); }
  /* The R1's Tailscale sign-in step under the R1 (#200040227). */
  .setup .tailnet-step { margin-top: var(--space-s); font-weight: var(--font-weight-strong); color: var(--color-text-secondary); }
  .setup .panel-name {
    font-size: var(--font-size-title); font-weight: var(--font-weight-heavy);
    letter-spacing: var(--letter-spacing-tight); line-height: var(--line-height); color: var(--color-text-secondary);
  }
  .setup .model { font-family: var(--font-family-code); font-size: var(--font-size-label); font-weight: var(--font-weight-body); letter-spacing: 0; color: var(--color-text-tertiary); }
  .setup .shared-key { margin-top: var(--space-l); }
  .setup .commit {
    font-size: var(--font-size-name); font-weight: var(--font-weight-heavy);
    letter-spacing: var(--letter-spacing-tight); line-height: var(--line-height);
  }
  .setup .failure pre { white-space: pre-wrap; margin: var(--space-xs) 0 0; color: var(--color-text-tertiary); }
  .setup .acl, .setup .key-link { white-space: pre-wrap; overflow-wrap: anywhere; margin: var(--space-s) 0 0; color: var(--color-text-secondary); }

  .setup .projects { display: flex; flex-direction: column; gap: var(--space-xl); }
  /* A theme pick comes back to the project's row (#200040084), with room above it. */
  .setup .project { scroll-margin-top: var(--space-xl); }
  .setup .project + .project { margin-top: calc(var(--setup-project-gap) - var(--space-xl)); }
  .setup .project-name { display: flex; flex-direction: column; gap: var(--space-xs); }
  .setup .product {
    font-size: var(--font-size-name); font-weight: var(--font-weight-heavy);
    letter-spacing: var(--letter-spacing-tight); line-height: var(--line-height);
  }
  .setup .folder { font-size: var(--font-size-label); color: var(--color-text-tertiary); }
  .setup .theme { display: flex; align-items: center; gap: var(--space-xs); margin-top: var(--space-s); }
  .setup .theme .label { margin-left: var(--space-xs); }
  .setup .swatch { width: var(--swatch-size); height: var(--swatch-size); border-radius: var(--radius-swatch); }
  .setup .swatch.dev-1, .setup .dot.dev-1 { background: var(--color-dev-1); }
  .setup .swatch.dev-2, .setup .dot.dev-2 { background: var(--color-dev-2); }
  .setup .devs { flex: 1; min-width: 0; }
  .setup .project-chip { margin-bottom: var(--space-m); }
  .setup .dev { display: flex; align-items: center; gap: var(--space-l); height: var(--touch-target); }
  .setup .dot { width: var(--mark-size); height: var(--mark-size); border-radius: var(--radius-pill); flex: none; }
  .setup .dev-name {
    font-size: var(--font-size-title); font-weight: var(--font-weight-heavy);
    letter-spacing: var(--letter-spacing-tight); line-height: var(--line-height);
  }
  .setup .dev-state { margin-left: auto; color: var(--color-text-secondary); display: inline-flex; align-items: center; gap: var(--space-s); }
  .setup .dev-state.quiet { color: var(--color-text-tertiary); }
  .setup .dev-note { margin: 0 0 var(--space-s) calc(var(--mark-size) + var(--space-l)); }
  .setup .send-test { display: flex; align-items: baseline; gap: var(--space-l); }
  .setup .send-test .text-button { margin-top: 0; }
  .setup .held-ring { width: var(--space-l); height: var(--space-l); fill: none; stroke-width: 3; stroke-linecap: round; }
  .setup .held-ring circle { stroke: var(--color-quiet); }
  .setup .held-ring path { stroke: var(--color-text-secondary); }
  .setup .add-project { margin-left: var(--setup-label-column); }
  /* TAKE OFF under a project's theme picker, and NOT ON THE PANEL under the projects with PUT ON or why not (#200040235). */
  .setup .not-on-panel { scroll-margin-top: var(--space-xl); }
  .setup .project + .not-on-panel { margin-top: calc(var(--setup-project-gap) - var(--space-xl)); }
  .setup .off-list { flex: 1; min-width: 0; margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: var(--space-l); }
  .setup .off-project { display: grid; grid-template-columns: var(--setup-label-column) minmax(0, 1fr); align-items: baseline; }
  .setup .off-project .text-button { margin-top: 0; }
  /* The theme picker under a project's Devs (#200039759, #200040084 SetupThemePicker): four equal columns, so a theme sits
     in the same place in every project. A free theme is one filled button; mine has a Mint ring; a taken one is unfilled and faded. */
  .setup .theme-picker { display: flex; flex-direction: column; gap: var(--space-s); margin-top: var(--space-l); }
  .setup .theme-options { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-m); }
  .setup .theme-option {
    display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-xs); min-width: 0;
    min-height: var(--setup-theme-option-height); box-sizing: border-box; padding: var(--space-l);
    border: 0; border-radius: var(--radius-card); background: var(--color-surface);
    font: inherit; text-align: left; color: var(--color-text-secondary);
  }
  .setup .theme-option .label { overflow-wrap: anywhere; }
  .setup .swatches { display: flex; gap: var(--space-xs); }
  .setup .theme-name {
    font-size: var(--font-size-label); font-weight: var(--font-weight-strong); letter-spacing: var(--letter-spacing-label); line-height: var(--line-height);
  }
  .setup .theme-option.chosen { box-shadow: inset 0 0 0 var(--border-width-outline) var(--color-mint); }
  .setup .theme-option.chosen .theme-name { color: var(--color-text); }
  .setup .theme-option .label.done { color: var(--color-mint); }
  .setup .theme-option.taken { background: none; color: var(--color-text-tertiary); }
  .setup .theme-option.taken .swatches { opacity: var(--opacity-off); }
  .setup .theme-option .label.act { color: var(--color-ocean); }
  .setup button.theme-option { cursor: pointer; }

  .setup details summary { list-style: none; cursor: pointer; }
  .setup details summary::-webkit-details-marker { display: none; }
  .setup details summary .label::before { content: "▸ "; }
  .setup details[open] summary .label::before { content: "▾ "; }
  .setup details form { display: flex; align-items: center; gap: var(--space-m); margin: var(--space-l) 0; }
  .setup details label { color: var(--color-text-tertiary); }
  .setup .pin-form form { display: flex; align-items: center; gap: var(--space-m); margin: var(--space-s) 0; }
  .setup .pin-boxes { display: flex; gap: var(--space-s); }
  .setup .pin-form .pin-box { width: var(--button-height); margin: 0; padding: 0; text-align: center; }
  .setup details input, .setup .pin-form input {
    font: inherit; height: var(--button-height); box-sizing: border-box; padding: 0 var(--space-l); margin-left: var(--space-m);
    border-radius: var(--radius-card); border: var(--border-width-outline) solid var(--color-outline);
    background: transparent; color: var(--color-text-secondary);
  }
  .setup .pill {
    height: var(--button-height); padding: 0 var(--space-xl); border: 0; border-radius: var(--radius-pill); cursor: pointer;
    font-family: inherit; font-size: var(--font-size-label); font-weight: var(--font-weight-heavy);
    letter-spacing: var(--letter-spacing-label); background: var(--color-ocean); color: var(--color-bg);
  }
  /* The first-time steps (#200039964): the rail Project → Panel → Check, then the one step for what is on the cable. */
  .setup .topbar { display: flex; justify-content: space-between; }
  .setup .rail { margin: var(--setup-project-gap) 0 0; padding: 0; list-style: none; display: flex; }
  .setup .rail-step { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--space-m); }
  .setup .rail-head { display: flex; align-items: center; }
  .setup .rail-mark {
    width: var(--space-xl); height: var(--space-xl); flex: none; box-sizing: border-box; border-radius: var(--radius-pill);
    display: flex; align-items: center; justify-content: center;
    font-size: var(--font-size-label); font-weight: var(--font-weight-strong); font-variant-numeric: tabular-nums;
    border: var(--border-width-outline) solid var(--color-outline); color: var(--color-text-tertiary);
  }
  .setup .rail-step.done .rail-mark { border: 0; background: var(--color-mint); color: var(--color-bg); }
  .setup .rail-step.current .rail-mark { border: 0; background: var(--color-text-secondary); color: var(--color-bg); }
  .setup .rail-mark svg, .setup .tick svg {
    width: 50%; height: 50%; fill: none; stroke: currentColor; stroke-width: 3.5; stroke-linecap: round; stroke-linejoin: round;
  }
  .setup .rail-line { flex: 1; height: var(--border-width-outline); background: var(--color-quiet); margin: 0 var(--space-l); }
  .setup .rail-name {
    font-size: var(--font-size-title); font-weight: var(--font-weight-heavy);
    letter-spacing: var(--letter-spacing-tight); line-height: var(--line-height); color: var(--color-text-tertiary);
  }
  .setup .rail-step.current .rail-name { color: var(--color-text-secondary); }
  .setup .step { margin-top: var(--setup-group-gap); display: flex; flex-direction: column; gap: var(--setup-project-gap); }
  .setup .step-head { display: flex; flex-direction: column; gap: var(--space-m); }
  .setup .step-head .label { display: inline-flex; align-items: center; gap: var(--space-s); }
  .setup .step-head p { color: var(--color-text-tertiary); }
  .setup .step-rows { display: flex; flex-direction: column; gap: var(--setup-row-gap); }
  .setup .step-row .row-label { padding-top: var(--space-xs); }
  .setup .row-body { flex: 1; min-width: 0; }
  .setup .checklist { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: var(--setup-step-gap); }
  .setup .checklist li { display: flex; gap: var(--space-l); align-items: flex-start; }
  .setup .tick {
    width: var(--icon-size); height: var(--icon-size); flex: none; box-sizing: border-box; border-radius: var(--radius-pill);
    display: flex; align-items: center; justify-content: center;
    font-size: var(--font-size-label); font-weight: var(--font-weight-heavy); color: var(--color-bg);
  }
  .setup .item-done .tick { background: var(--color-mint); }
  .setup .item-do .tick { background: var(--color-text-secondary); }
  .setup .item-alert .tick { background: var(--color-alert); }
  .setup .item-later .tick { border: var(--border-width-outline) solid var(--color-outline); color: var(--color-text-tertiary); }
  .setup .item-text { max-width: var(--setup-line-width); color: var(--color-text-tertiary); padding-top: var(--space-xs); }
  .setup .item-do .item-text, .setup .item-alert .item-text, .setup .do-text {
    font-size: var(--font-size-title); font-weight: var(--font-weight-heavy); letter-spacing: var(--letter-spacing-tight);
    line-height: var(--line-height); color: var(--color-text-secondary); padding-top: 0;
  }
  .setup .do-text { max-width: var(--setup-line-width); }
  .setup .plug-in { display: flex; flex-direction: column; gap: var(--space-xl); }
  .setup .help .note { margin: var(--setup-step-gap) 0 var(--space-l); }
  .setup .reason { font-size: var(--font-size-body); color: var(--color-text-tertiary); }
  .setup .status { display: flex; align-items: center; gap: var(--space-m); font-weight: var(--font-weight-strong); color: var(--color-text-secondary); }
  .setup .waiting { width: var(--progress-mark-size); height: var(--progress-mark-size); flex: none; fill: none; stroke-width: 3; stroke-linecap: round; }
  .setup .waiting circle { stroke: var(--color-quiet); }
  .setup .waiting path { stroke: var(--color-text-secondary); }
</style>`;
