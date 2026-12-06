// What I opened through the runner's links (#200039579 previews, #200039654 acceptance): which product's Dev and
// which commit. Kept in memory; a handful of recent commits is all anything asks about, older ones are dropped.

// Short enough for a link the PM session writes, long enough to name one commit.
export const isCommitId = (value: string) => /^[0-9a-f]{7,40}$/.test(value);
// A short id in the link and the full one the Mac read name the same commit.
const sameCommit = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);

const KEEP = 20;

type Opened = { product: string; dev: string; commit: string };

export function createOpenedLinks() {
  let opened: Opened[] = [];
  return {
    record(product: string, dev: string, commit: string) {
      opened = [...opened, { product, dev, commit }].slice(-KEEP);
    },
    has: (product: string, dev: string, sha: string) => opened.some((seen) => seen.product === product && seen.dev === dev && sameCommit(seen.commit, sha)),
  };
}
