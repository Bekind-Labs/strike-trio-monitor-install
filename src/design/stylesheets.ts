// The panel's stylesheets, for the tests that guard them: every .css file under src/, tokens.css aside, found by
// walking the folder — so a new stylesheet is guarded the day it is added.
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { TOKENS_FILE } from "./read-tokens";

export const SRC = join(import.meta.dirname, "..");

export function filesIn(dir: string, wanted: (name: string) => boolean): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesIn(path, wanted);
    return wanted(entry.name) ? [path] : [];
  });
}

export const panelStylesheets = (): string[] => filesIn(SRC, (name) => name.endsWith(".css")).filter((path) => path !== TOKENS_FILE);

export type Rule = { file: string; selectors: string; body: string };

// Every rule in the panel's stylesheets, comments dropped; @-rules' own braces are skipped, their inner rules kept.
// file is relative to src/, e.g. screen/TrackCard.css.
export const panelRules = (): Rule[] =>
  panelStylesheets().flatMap((path) => {
    const bare = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    return [...bare.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ file: relative(SRC, path), selectors: selectors.trim(), body }));
  });
