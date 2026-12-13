// Small helpers every section of the setup page shares: text that came from outside is escaped, commits are short.
export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export const short = (commit: string) => escapeHtml(commit.slice(0, 7));

// "A", "A and B", "A, B and C".
export const listOf = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
