// Reads the named values out of tokens.css, for tests and build scripts that need a token outside CSS
// (contrast checks, the app manifest's colors, the home-screen icon).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEV_SLOTS, THEMES, type DevSlot, type Theme } from "../monitor/dev-colors";

export const TOKENS_FILE = join(import.meta.dirname, "tokens.css");

const declarations = (block: string): Record<string, string> =>
  Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));

// The rule whose selector list holds selector, as its declarations; none: empty.
function ruleOf(css: string, selector: string): Record<string, string> {
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (selectors.split(",").some((one) => one.trim() === selector)) return declarations(body);
  }
  return {};
}

const source = () => readFileSync(TOKENS_FILE, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// The page's own values: the :root rule.
export function readTokens(): Record<string, string> {
  return ruleOf(source(), ":root");
}

// Each project theme's two Dev colours (#200039762), as the browser resolves them: the theme's own rule over :root,
// a var(--name) followed to its value.
export function readThemes(): Record<Theme, Record<DevSlot, string>> {
  const css = source();
  const root = ruleOf(css, ":root");
  const resolve = (value: string): string => {
    const named = /^var\(--([\w-]+)\)$/.exec(value);
    return named ? resolve(root[named[1]] ?? value) : value;
  };
  return Object.fromEntries(
    THEMES.map((theme) => {
      const values = { ...root, ...ruleOf(css, `[data-theme="${theme}"]`) };
      return [theme, Object.fromEntries(DEV_SLOTS.map((slot) => [slot, resolve(values[`color-${slot}`] ?? "")]))];
    }),
  ) as Record<Theme, Record<DevSlot, string>>;
}
