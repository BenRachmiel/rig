/** 12,480 */
export const formatCount = (n: number) => Math.round(n).toLocaleString("en-US");

/** A hue (0-359) that is always the same for the same name, so a missing cover keeps its colour. */
export function hueOf(name: string): number {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return hash % 360;
}

/** Placeholder artwork: a gradient in the name's own hue. */
export function gradientFor(name: string): string {
  const hue = hueOf(name);
  return `linear-gradient(135deg, oklch(0.62 0.19 ${hue}), oklch(0.38 0.15 ${(hue + 50) % 360}))`;
}

/** The first letter to show on placeholder artwork, skipping a leading "The ". */
export function initialOf(name: string): string {
  const trimmed = name.trim().replace(/^the\s+/i, "");
  return (trimmed || name.trim()).charAt(0).toUpperCase() || "?";
}

export interface GenreShare {
  name: string;
  plays: number;
  /** Whole percent of all genre-tagged plays. */
  percent: number;
}

/** The biggest genres with their share of genre-tagged plays. */
export function topGenres(genres: { name: string; plays: number }[], count = 3): GenreShare[] {
  const total = genres.reduce((sum, g) => sum + g.plays, 0);
  if (total <= 0) return [];
  return [...genres]
    .sort((a, b) => b.plays - a.plays || a.name.localeCompare(b.name))
    .slice(0, count)
    .map((g) => ({ ...g, percent: Math.round((g.plays / total) * 100) }));
}

/** Bar heights (0-1) for a 24-hour histogram; all zero when nothing was played. */
export function hourBars(byHour: number[]): number[] {
  const max = Math.max(0, ...byHour);
  return byHour.map((n) => (max > 0 ? n / max : 0));
}
