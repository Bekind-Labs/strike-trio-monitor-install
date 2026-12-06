// Which pushes I opened the preview of before "PR해" (#200039563). Opened on the phone, it is kept here; opened in
// the Mac's browser through the runner's /open link, the runner says so on the action (#200039579) — either one
// unlocks. Per product, Dev and pushed commit — a new push is a new key, so "PR해" locks again. Kept in
// localStorage too, so a panel the browser reloaded after the preview opened still knows; a phone that blocks
// storage remembers for as long as the page stays open.
import type { NextAction } from "../monitor/types";

const STORAGE_KEY = "strike-trio-monitor:preview-opened";
// A handful of recent pushes is all "PR해" ever needs; older ones are dropped.
const KEEP = 20;

// Only when storage is blocked: remembered while the page stays open.
const unsaved = new Set<string>();

function readSaved(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((key): key is string => typeof key === "string") : [];
  } catch {
    return [];
  }
}

// The push this action's preview shows; without a commit, the action itself stands in for it.
export function openedKeyOf(action: NextAction): string | null {
  if (action.kind !== "say" || !action.preview) return null;
  return JSON.stringify([action.product, action.dev, action.preview.sha ?? action.id]);
}

function hasOpened(key: string): boolean {
  return readSaved().includes(key) || unsaved.has(key);
}

// Whether "PR해" may go: its preview was opened here or, as the runner says, on the Mac.
export function isPreviewOpened(action: NextAction): boolean {
  if (action.kind === "say" && action.preview?.opened) return true;
  const key = openedKeyOf(action);
  return key !== null && hasOpened(key);
}

export function markOpened(key: string): void {
  try {
    const kept = [...readSaved().filter((saved) => saved !== key), key].slice(-KEEP);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
  } catch {
    unsaved.add(key);
  }
}
