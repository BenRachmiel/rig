import { reverbApi } from "@/lib/reverb-api";
import type { AlbumSummary } from "@/types/api";

const FIRST_DECADE = 1900;
/** The most getAlbumList2 gives at once. */
const PAGE = 500;
const LAST_KEY = "home-decade";

export function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Some albums of a decade that has any, picked at random; the decade of the last visit only if no
 * other will do. Null when no album has a year.
 */
export async function pickDecade(count: number): Promise<{ decade: number; albums: AlbumSummary[] } | null> {
  const newest = Math.floor(new Date().getFullYear() / 10) * 10;
  const all = Array.from({ length: (newest - FIRST_DECADE) / 10 + 1 }, (_, i) => FIRST_DECADE + i * 10);
  const last = Number(localStorage.getItem(LAST_KEY));
  const order = shuffle(all).sort((a, b) => Number(a === last) - Number(b === last));
  for (const decade of order) {
    const albums = await reverbApi.getAlbumsByYear(decade, decade + 9, PAGE);
    if (!albums.length) continue;
    localStorage.setItem(LAST_KEY, String(decade));
    return { decade, albums: shuffle(albums).slice(0, count) };
  }
  return null;
}
