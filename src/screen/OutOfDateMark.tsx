import "./OutOfDateMark.css";

// A project's monitor files are older than the runner needs (#200039761): the setup canvas's OUT OF DATE chip
// (SetupEverydayNotices), in the product's header line on the Flip and the R1. Filled Cloud 500, not Peach — nothing
// is stopped yet. What to do is on the setup page.
export function OutOfDateMark() {
  return <span className="files-out-of-date">OUT OF DATE</span>;
}
