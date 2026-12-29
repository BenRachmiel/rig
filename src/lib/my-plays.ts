/** The viewer's own plays, set against an artist's or an album's songs. Needs preamp 0.2.25. */
import { loadPlayCounts } from "@/lib/stats/library-data";
import type { PlayCounts } from "@/lib/stats/query";
import type { AlbumSummary, SongID3 } from "@/types/api";

export const HISTORY_MONTHS = 12;
const TOP_SONGS = 5;

/** A song, with what it takes to play it: its album and its place there. */
export interface Track {
  song: SongID3;
  album: AlbumSummary;
  index: number;
}

export interface Month {
  /** YYYY-MM */
  key: string;
  /** First and last day, both included. */
  from: string;
  to: string;
}

const day = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The calendar months up to and including this one, oldest first. */
export function lastMonths(now: Date, count = HISTORY_MONTHS): Month[] {
  return Array.from({ length: count }, (_, i) => {
    const first = new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    return { key: day(first).slice(0, 7), from: day(first), to: day(last) };
  });
}

/** Which track of an album this is: titles alone repeat across discs. */
export const placeOf = (disc: number | null | undefined, track: number | null | undefined, title: string) =>
  `${disc || 1}/${track || 0}/${title}`;

/** Plays of an album's songs, by `placeOf`. */
export const playsByPlace = (tracks: Track[], counts?: PlayCounts) =>
  new Map(tracks.map(({ song }) => [placeOf(song.discNumber, song.track, song.title), counts?.get(song.id) ?? 0]));

export const loadPlays = () => loadPlayCounts("", "");

export const loadMonthlyPlays = () =>
  Promise.all(lastMonths(new Date()).map(async (m) => ({ ...m, counts: await loadPlayCounts(m.from, m.to) })));

export const playsOf = (songs: SongID3[], counts: PlayCounts) => songs.reduce((n, s) => n + (counts.get(s.id) ?? 0), 0);

export function summarise(tracks: Track[], counts: PlayCounts) {
  const played = tracks.map((t) => ({ ...t, plays: counts.get(t.song.id) ?? 0 })).filter((t) => t.plays > 0);
  return {
    plays: played.reduce((n, t) => n + t.plays, 0),
    seconds: played.reduce((n, t) => n + t.plays * t.song.duration, 0),
    top: played.sort((a, b) => b.plays - a.plays).slice(0, TOP_SONGS),
  };
}
