// A working Dev's card colour (#200039541, #200039762): each project has a theme of two colours, one per Dev slot,
// in the order of the project's Devs. Four themes, so up to four projects each have their own colours (#200040026). The colours themselves live in tokens.css — `--color-dev-1` and `--color-dev-2`,
// filled by `[data-theme]` on the project's part of the screen. Peach 700 is "needs you" — never a Dev colour.
export const THEMES = ["sorbet", "mint", "volt", "flare"] as const;
export type Theme = (typeof THEMES)[number];

// Sorbet when the project names none, or names one that is not a theme (#200039762).
export const DEFAULT_THEME: Theme = "sorbet";
export const themeOf = (value: unknown): Theme => (THEMES.includes(value as Theme) ? (value as Theme) : DEFAULT_THEME);

export const DEV_SLOTS = ["dev-1", "dev-2"] as const;
export type DevSlot = (typeof DEV_SLOTS)[number];

// A Dev takes the slot of its place in its product; a third starts over.
export const slotOfPlace = (place: number): DevSlot => DEV_SLOTS[place % DEV_SLOTS.length];

// A product's theme, as its tracks carry it (#200039762); Sorbet for a product with none.
export const themeOfProduct = (tracks: { product: string; theme?: Theme }[], product: string | undefined): Theme =>
  themeOf(tracks.find((track) => track.product === product)?.theme);

// The tracks of each product given their slots by place — for the demo, which has no config (#200039541).
export function colouredByPlace<T extends { product: string }>(tracks: T[]): (T & { color: DevSlot })[] {
  const seen = new Map<string, number>();
  return tracks.map((track) => {
    const place = seen.get(track.product) ?? 0;
    seen.set(track.product, place + 1);
    return { ...track, color: slotOfPlace(place) };
  });
}
