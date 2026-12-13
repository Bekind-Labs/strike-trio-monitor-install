// The parts every first-time step draws the same way (#200039964, #200039758): a row along the label column, and the
// STATUS row whose line the page's script keeps live (status-line.ts).
const WAITING = `<svg class="waiting" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 9 9"/></svg>`;

// attrs: extra attributes on the row, such as a project's data-theme.
export const stepRow = (label: string, body: string, attrs = "") => `<div class="row step-row"${attrs}>
<span class="label row-label">${label}</span>
<div class="row-body">${body}</div>
</div>`;

// status: markup, escaped by the caller.
export const statusRow = (status: string) => stepRow("STATUS", `<div class="status">${WAITING}<span id="status" role="status" aria-live="polite">${status}</span></div>`);
