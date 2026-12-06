// The open panel follows the runner's version (#200039661). The runner updates itself and restarts on a new
// commit (runner/updater.ts), but a page left open keeps its old code. Every state reply names the runner's build
// commit; the page knows its own from the build (vite.config.ts). When they differ, the page reloads — not while
// the PM is in the middle of something (isBusy), and only once for a given runner commit: the commit it reloaded
// for is kept in storage, so a reload that still brings the old page does not loop. Then seen() says the
// versions differ, for the header line.
type Options = {
  pageCommit: string | undefined;
  storage: Pick<Storage, "getItem" | "setItem">;
  reload: () => void;
  isBusy: () => boolean;
};

export type Follower = {
  // Takes the runner's commit from a state reply; true when the page and the runner stay on different versions.
  // pressing: a press is still on its way to the Mac — a reload now would lose its answer.
  seen(runnerCommit: string, pressing?: boolean): boolean;
};

const RELOADED_FOR = "monitor-reloaded-for";
const isCommit = (value: string | undefined): value is string => value !== undefined && /^[0-9a-f]{40}$/.test(value);

export function followRunner({ pageCommit, storage, reload, isBusy }: Options): Follower {
  return {
    seen(runnerCommit, pressing = false) {
      if (!isCommit(pageCommit) || !isCommit(runnerCommit) || runnerCommit === pageCommit) return false;
      if (storage.getItem(RELOADED_FOR) === runnerCommit) return true;
      if (pressing || isBusy()) return false;
      storage.setItem(RELOADED_FOR, runnerCommit);
      reload();
      return false;
    },
  };
}
