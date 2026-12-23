import type { ListeningRange, ListeningStats } from "./listening-api";

/** Sample data for designing the stats UI before any plays exist (`/listening?demo`). */

const ARTISTS = ["Weyes Blood", "Fleet Foxes", "MF DOOM", "AIR", "Sufjan Stevens", "The Cure", "Magdalena Bay", "Steely Dan", "Cocteau Twins", "James Blake"];
const ALBUMS = ["Titanic Rising", "Helplessness Blues", "MM..FOOD", "Moon Safari", "Carrie & Lowell", "Disintegration", "Imaginal Disk", "Aja", "Heaven or Las Vegas", "Trying Times"];
const SONGS = ["Everyday", "The Shrine / An Argument", "Beef Rapp", "La femme d'argent", "Fourth of July", "Lovesong", "Tunnel Vision", "Peg", "Cherry-Coloured Funk", "Lindisfarne"];
const GENRES = ["Indie Folk", "Art Pop", "Hip Hop", "Electronic", "Post-Punk", "Synth-Pop", "Rock", "Dream Pop"];

const POINTS: Record<ListeningRange, { n: number; bucket: ListeningStats["bucket"] }> = {
  "7d": { n: 7, bucket: "day" },
  "30d": { n: 30, bucket: "day" },
  "90d": { n: 90, bucket: "day" },
  "1y": { n: 12, bucket: "month" },
  all: { n: 18, bucket: "month" },
};

/** Small deterministic PRNG so the demo (and its tests) never change between renders. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function bucketLabel(i: number, n: number, bucket: "day" | "month") {
  const d = new Date(Date.UTC(2026, 11, 22));
  if (bucket === "day") d.setUTCDate(d.getUTCDate() - (n - 1 - i));
  else d.setUTCMonth(d.getUTCMonth() - (n - 1 - i), 1);
  return d.toISOString().slice(0, bucket === "day" ? 10 : 7);
}

export function demoListening(range: ListeningRange): ListeningStats {
  const rand = mulberry32(range.length * 7919 + range.charCodeAt(0));
  const { n, bucket } = POINTS[range];
  const scale = bucket === "day" ? 1 : 20;

  const series = Array.from({ length: n }, (_, i) => {
    const weekend = bucket === "day" && [0, 6].includes(new Date(bucketLabel(i, n, bucket)).getUTCDay());
    const plays = Math.round(rand() * 22 * scale * (weekend ? 1.4 : 1));
    return { bucket: bucketLabel(i, n, bucket), plays, seconds: plays * (170 + Math.round(rand() * 90)) };
  });
  const plays = series.reduce((sum, p) => sum + p.plays, 0);
  const seconds = series.reduce((sum, p) => sum + p.seconds, 0);

  // Evening-heavy listening curve.
  const byHour = Array.from({ length: 24 }, (_, h) => Math.round((plays / 40) * (0.2 + Math.exp(-((h - 21) ** 2) / 18) + 0.6 * Math.exp(-((h - 11) ** 2) / 12)) * (0.8 + rand() * 0.4)));

  const ranked = <T,>(names: string[], make: (name: string, i: number, p: number) => T & { plays: number }) =>
    names
      .map((name, i) => make(name, i, Math.max(1, Math.round((plays / 5) * (1 - i * 0.09) * (0.8 + rand() * 0.2)))))
      .sort((a, b) => b.plays - a.plays);

  const topArtists = ranked(ARTISTS, (name, i, p) => ({ id: `demo-ar${i}`, name, albumId: `demo-al${i}`, plays: p, seconds: p * 215 }));
  const topAlbums = ranked(ALBUMS, (name, i, p) => ({ id: `demo-al${i}`, name, artist: ARTISTS[i], plays: p, seconds: p * 215 }));
  const topSongs = ranked(SONGS, (title, i, p) => ({ id: `demo-s${i}`, title, artist: ARTISTS[i], albumId: `demo-al${i}`, plays: Math.max(1, Math.round(p / 2)), seconds: Math.round(p / 2) * 215 }));
  const genres = ranked(GENRES, (name, _i, p) => ({ name, plays: p }));

  return {
    range,
    bucket,
    totals: { plays, seconds, artists: ARTISTS.length * 6, albums: ALBUMS.length * 5, songs: Math.round(plays * 0.7) },
    series,
    byHour,
    topArtists,
    topAlbums,
    topSongs,
    genres,
  };
}
