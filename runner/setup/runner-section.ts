// RUNNER and DEVELOPER on the everyday setup page (#200039961): which commit runs and whether it is current, with a
// failed update in the code's words (#200039314); the branch form folded away, only on a runner installed from the repository.
import type { SetupStatus } from "../server.ts";
import { escapeHtml, short } from "./html.ts";

// Also on the first-time steps, for an update that waits or went wrong — in the code's words (#200039964).
export function renderRunnerState({ commit, update }: SetupStatus): string {
  if (!update) {
    return `<span class="label">UPDATES OFF</span>
<p class="note">Updates are off — this runner was started by hand. Run <code>runner/install.command</code> to start it at login and keep it on a branch.</p>`;
  }
  const state = update.held ? `<span class="chip">UPDATE WAITING</span>` : `<span class="label"><span class="done">UP TO DATE</span> · ${escapeHtml(update.branch.toUpperCase())}</span>`;
  const failure = update.failure
    ? `\n<div class="failure" role="alert"><span class="label needs-you">UPDATE FAILED</span><p class="note">The update to <code>${short(update.failure.commit)}</code> (${escapeHtml(update.failure.branch)}) failed —
still running <code>${short(commit)}</code>. The next commit on the branch is tried when it arrives.</p>
<pre>${escapeHtml(update.failure.message)}</pre></div>`
    : "";
  const problem = update.problem ? `\n<div class="failure" role="alert"><span class="label needs-you">UPDATE FAILED</span><pre>${escapeHtml(update.problem)}</pre></div>` : "";
  return state + failure + problem;
}

export function renderRunner(status: SetupStatus): string {
  return `<div class="column runner">
<span class="label">RUNNER</span>
<span class="commit">${short(status.commit)}</span>
${renderRunnerState(status)}
</div>`;
}

export function renderDeveloper({ update }: SetupStatus): string {
  if (!update) return "";
  return `<section class="group row">
<span class="label row-label">DEVELOPER</span>
<details>
<summary><span class="label act">BRANCH AND UPDATES</span></summary>
<form method="post" action="/setup/branch">
  <label>Follow branch <input name="branch" value="${escapeHtml(update.branch)}" required></label>
  <button type="submit" class="pill">SAVE</button>
</form>
<p class="note"><code>main</code> runs each merge right away, <code>production</code> the stable version.</p>
</details>
</section>`;
}
