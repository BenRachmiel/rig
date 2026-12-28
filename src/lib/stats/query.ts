/** A question about the library: what to count, grouped how, over which songs, drawn how. */

export const MEASURES = { songs: "Songs", albums: "Albums", artists: "Artists", hours: "Hours", gigabytes: "Gigabytes", plays: "Plays" } as const;
export const GROUPS = {
  genre: "Genre", artist: "Artist", album: "Album", decade: "Decade", year: "Release year", added: "Month added", format: "Format", rating: "Rating",
} as const;
export const VIEWS = { bars: "Bars", line: "Line", songs: "Songs" } as const;
export const PLAYED = { any: "Any", played: "Played", never: "Never played", "never-album": "On albums never played" } as const;

export interface Query {
  measure: keyof typeof MEASURES;
  group: keyof typeof GROUPS;
  view: keyof typeof VIEWS;
  /** Running total along a line. */
  total: boolean;
  played: keyof typeof PLAYED;
  genre: string;
  format: string;
  artist: string;
  /** Release years, inclusive. */
  yearFrom: string;
  yearTo: string;
  /** Days (YYYY-MM-DD) the song was added, inclusive. */
  addedFrom: string;
  addedTo: string;
  /** Days bounding which plays count, inclusive. */
  playsFrom: string;
  playsTo: string;
  /** Fewest stars, "" for any. */
  rating: string;
  favorites: boolean;
}

export const DEFAULT_QUERY: Query = {
  measure: "songs", group: "genre", view: "bars", total: false, played: "any",
  genre: "", format: "", artist: "", yearFrom: "", yearTo: "", addedFrom: "", addedTo: "", playsFrom: "", playsTo: "",
  rating: "", favorites: false,
};

export function presets(year = new Date().getFullYear()): { name: string; query: Partial<Query> }[] {
  const y = String(year);
  return [
    { name: "Genres", query: {} },
    { name: `Genres of ${y} releases`, query: { yearFrom: y, yearTo: y } },
    { name: "Library over time", query: { group: "added", view: "line", total: true } },
    { name: "5-star songs", query: { view: "songs", rating: "5" } },
    { name: "Albums never played", query: { group: "album", played: "never-album" } },
    { name: "Most-played decades", query: { measure: "plays", group: "decade" } },
    { name: "Size by format", query: { measure: "gigabytes", group: "format" } },
    { name: "Added this year, unheard", query: { view: "songs", played: "never", addedFrom: `${y}-01-01` } },
  ];
}

/** Only what differs from the default, so that addresses stay short. */
export function toParams(query: Query): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== DEFAULT_QUERY[key as keyof Query]) params.set(key, String(value));
  }
  return params;
}

const CHOICES: Partial<Record<keyof Query, object>> = { measure: MEASURES, group: GROUPS, view: VIEWS, played: PLAYED };

/** Reads an address, ignoring what it does not understand. */
export function fromParams(params: URLSearchParams): Query {
  const query: Record<string, string | boolean> = { ...DEFAULT_QUERY };
  for (const [key, fallback] of Object.entries(DEFAULT_QUERY)) {
    const value = params.get(key);
    const choices = CHOICES[key as keyof Query];
    if (value === null || (choices && !Object.hasOwn(choices, value))) continue;
    query[key] = typeof fallback === "boolean" ? value === "true" : value;
  }
  return query as unknown as Query;
}

export interface LibrarySong {
  id: string;
  title: string;
  artist?: string;
  album?: string;
  artistId?: string;
  albumId?: string;
  year?: number;
  genre?: string;
  duration?: number;
  size?: number;
  suffix?: string;
  coverArt?: string;
  /** When it was first indexed. */
  created?: string;
  starred?: string;
  userRating?: number;
}

/** Plays per song id. */
export type PlayCounts = ReadonlyMap<string, number>;

export interface Row {
  key: string;
  label: string;
  value: number;
}

export interface Answer {
  /** For bars and lines: largest first, except along time, which runs forward. */
  rows: Row[];
  /** The songs that match, most played first. */
  songs: (LibrarySong & { plays: number })[];
}

const UNKNOWN = "Unknown";
const ALONG_TIME = new Set<Query["group"]>(["decade", "year", "added"]);

/** The local calendar day of an instant. */
const day = (instant: string) => new Date(instant).toLocaleDateString("sv-SE");

function groupOf(song: LibrarySong, group: Query["group"]): { key: string; label: string } {
  const named = (key: string | undefined, label = key) => ({ key: key || "", label: label || UNKNOWN });
  switch (group) {
    case "genre": return named(song.genre);
    case "artist": return named(song.artistId, song.artist);
    case "album": return named(song.albumId, song.album && song.artist ? `${song.album} · ${song.artist}` : song.album);
    case "decade": return song.year ? named(String(Math.floor(song.year / 10) * 10), `${Math.floor(song.year / 10) * 10}s`) : named("");
    case "year": return named(song.year ? String(song.year) : "");
    case "added": return named(song.created ? day(song.created).slice(0, 7) : "");
    case "format": return named(song.suffix, song.suffix?.toUpperCase());
    case "rating": return song.userRating ? named(String(song.userRating), "★".repeat(song.userRating)) : named("", "Unrated");
  }
}

function matches(song: LibrarySong, query: Query, plays: number, albumsPlayed: ReadonlySet<string>): boolean {
  const same = (value: string | undefined, wanted: string) => !wanted || (value ?? "").toLowerCase() === wanted.toLowerCase();
  const within = (value: string, from: string, to: string) => (!from || value >= from) && (!to || (value !== "" && value <= to));
  const year = song.year ?? 0;
  return (
    same(song.genre, query.genre) &&
    same(song.suffix, query.format) &&
    (!query.artist || (song.artist ?? "").toLowerCase().includes(query.artist.toLowerCase())) &&
    (!query.yearFrom || year >= Number(query.yearFrom)) &&
    (!query.yearTo || (year > 0 && year <= Number(query.yearTo))) &&
    within(song.created ? day(song.created) : "", query.addedFrom, query.addedTo) &&
    (!query.rating || (song.userRating ?? 0) >= Number(query.rating)) &&
    (!query.favorites || !!song.starred) &&
    (query.played === "any" ||
      (query.played === "played" && plays > 0) ||
      (query.played === "never" && plays === 0) ||
      (query.played === "never-album" && !albumsPlayed.has(song.albumId ?? "")))
  );
}

/** Every month from the first to the last, so that a line does not skip quiet ones. */
function months(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = first.split("-").map(Number);
  for (let key = first; key <= last; key = `${y}-${String(m).padStart(2, "0")}`) {
    out.push(key);
    [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
  }
  return out;
}

export function answer(songs: readonly LibrarySong[], counts: PlayCounts, query: Query): Answer {
  const albumsPlayed = new Set(songs.filter((s) => counts.has(s.id)).map((s) => s.albumId ?? ""));
  const found = songs
    .map((song) => ({ ...song, plays: counts.get(song.id) ?? 0 }))
    .filter((song) => matches(song, query, song.plays, albumsPlayed))
    .sort((a, b) => b.plays - a.plays || a.title.localeCompare(b.title));

  // Albums and artists are counted once each, the other measures add up
  interface Bucket { label: string; sum: number; ids: Set<string> }
  const buckets = new Map<string, Bucket>();
  for (const song of found) {
    const { key, label } = groupOf(song, query.group);
    let bucket = buckets.get(key);
    if (!bucket) buckets.set(key, (bucket = { label, sum: 0, ids: new Set() }));
    if (query.measure === "albums") bucket.ids.add(song.albumId ?? "");
    else if (query.measure === "artists") bucket.ids.add(song.artistId ?? "");
    else if (query.measure === "songs") bucket.sum += 1;
    else if (query.measure === "hours") bucket.sum += (song.duration ?? 0) / 3600;
    else if (query.measure === "gigabytes") bucket.sum += (song.size ?? 0) / 1e9;
    else bucket.sum += song.plays;
  }

  const distinct = query.measure === "albums" || query.measure === "artists";
  const valueOf = (b: { sum: number; ids: Set<string> }) => (distinct ? b.ids.size : b.sum);
  if (!ALONG_TIME.has(query.group)) {
    const rows = [...buckets].map(([key, b]) => ({ key, label: b.label, value: valueOf(b) }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
    return { rows, songs: found };
  }

  // What has no date has no place on a time axis
  let keys = [...buckets.keys()].filter(Boolean).sort();
  if (query.group === "added" && keys.length) keys = months(keys[0], keys[keys.length - 1]);
  const running = { sum: 0, ids: new Set<string>() };
  const rows = keys.map((key) => {
    const bucket = buckets.get(key) ?? { label: key, sum: 0, ids: new Set<string>() };
    let value = valueOf(bucket);
    if (query.total) {
      running.sum += bucket.sum;
      bucket.ids.forEach((id) => running.ids.add(id));
      value = valueOf(running);
    }
    return { key, label: bucket.label, value };
  });
  return { rows, songs: found };
}
