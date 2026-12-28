import { cleanFilename } from "@/lib/folder-name";
import { escapeLucene, fetchMusicBrainz, MB_BASE, MusicBrainzError, USER_AGENT } from "@/lib/musicbrainz";

const WIKIDATA_ITEM = "https://www.wikidata.org/wiki/";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
const REQUEST_TIMEOUT_MS = 15_000;
/** MusicBrainz allows one request per second. */
const PAUSE_MS = 1100;
/** How many of an artist's albums are tried to tell them from others of the name. */
const ALBUMS_TRIED = 2;
const SEARCH_LIMIT = 10;
/** MusicBrainz answers this when busy, even to a slow client. */
const BUSY = 503;
const BUSY_RETRIES = 4;

/** The introduction of a Wikipedia article, with what its licence asks to be shown. */
export interface About {
  title: string;
  url: string;
  text: string;
}

interface Named {
  id: string;
  name: string;
  aliases?: { name: string }[];
}

interface ReleaseGroup {
  id: string;
  title: string;
  "primary-type"?: string;
  "artist-credit"?: { name: string; artist: Named }[];
}

/** Library names are folder names, which drop some characters, so both sides are compared as folders. */
const same = (name: string, folder: string) => cleanFilename(name).toLowerCase() === folder.toLowerCase();
const isArtist = (artist: Named, folder: string) =>
  [artist, ...(artist.aliases ?? [])].some((a) => same(a.name, folder));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let turn: Promise<unknown> = Promise.resolve();

/** Waits longer after each busy answer. */
async function patiently<T>(url: string, pauseMs: number): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return (await fetchMusicBrainz(url)) as T;
    } catch (e) {
      if (!(e instanceof MusicBrainzError) || e.status !== BUSY || attempt === BUSY_RETRIES) throw e;
      await sleep(pauseMs * 2 ** attempt);
    }
  }
}

/** One MusicBrainz request at a time, spaced out. */
function musicbrainz<T>(path: string, pauseMs: number): Promise<T> {
  const answer = turn.then(() => patiently<T>(`${MB_BASE}${path}`, pauseMs));
  turn = answer.catch(() => {}).then(() => sleep(pauseMs));
  return answer;
}

async function wikimedia<T>(url: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${url}?${new URLSearchParams({ ...params, format: "json" })}`, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} returned ${res.status}`);
  return res.json();
}

/** The album of this name by an artist of this name, an album before a single or EP. */
async function releaseGroup(artist: string, album: string, pauseMs: number): Promise<ReleaseGroup | null> {
  const query = `releasegroup:"${escapeLucene(album)}" AND artist:"${escapeLucene(artist)}"`;
  const found = await musicbrainz<{ "release-groups"?: ReleaseGroup[] }>(
    `/release-group?query=${encodeURIComponent(query)}&fmt=json&limit=${SEARCH_LIMIT}`,
    pauseMs,
  );
  const matches = (found["release-groups"] ?? []).filter(
    (g) => same(g.title, album) && g["artist-credit"]?.some((c) => same(c.name, artist) || isArtist(c.artist, artist)),
  );
  return matches.find((g) => g["primary-type"] === "Album") ?? matches[0] ?? null;
}

/**
 * The artist's id: one of their albums in the library says which of the namesakes they are. Without
 * that, a name only one artist has. Null rather than a guess.
 */
async function artistId(artist: string, albums: string[], pauseMs: number): Promise<string | null> {
  for (const album of albums.slice(0, ALBUMS_TRIED)) {
    const credit = (await releaseGroup(artist, album, pauseMs))?.["artist-credit"]?.find(
      (c) => same(c.name, artist) || isArtist(c.artist, artist),
    );
    if (credit) return credit.artist.id;
  }
  const found = await musicbrainz<{ artists?: Named[] }>(
    `/artist?query=${encodeURIComponent(escapeLucene(artist))}&fmt=json&limit=${SEARCH_LIMIT}`,
    pauseMs,
  );
  const namesakes = (found.artists ?? []).filter((a) => isArtist(a, artist));
  return namesakes.length === 1 ? namesakes[0].id : null;
}

/** MusicBrainz links to Wikidata, which knows the article's name. */
async function article(entity: "artist" | "release-group", id: string, pauseMs: number): Promise<About | null> {
  const { relations } = await musicbrainz<{ relations?: { type: string; url?: { resource: string } }[] }>(
    `/${entity}/${id}?inc=url-rels&fmt=json`,
    pauseMs,
  );
  const item = relations
    ?.find((r) => r.type === "wikidata" && r.url?.resource.startsWith(WIKIDATA_ITEM))
    ?.url?.resource.slice(WIKIDATA_ITEM.length);
  if (!item) return null;

  const wikidata = await wikimedia<{ entities?: Record<string, { sitelinks?: { enwiki?: { title: string } } }> }>(
    WIKIDATA_API,
    { action: "wbgetentities", ids: item, props: "sitelinks", sitefilter: "enwiki" },
  );
  const title = wikidata.entities?.[item]?.sitelinks?.enwiki?.title;
  if (!title) return null;

  const wikipedia = await wikimedia<{ query?: { pages?: { extract?: string; fullurl?: string }[] } }>(WIKIPEDIA_API, {
    action: "query",
    formatversion: "2",
    prop: "extracts|info",
    inprop: "url",
    exintro: "1",
    explaintext: "1",
    titles: title,
  });
  const page = wikipedia.query?.pages?.[0];
  const text = page?.extract?.trim();
  return text && page?.fullurl ? { title, url: page.fullurl, text } : null;
}

export async function aboutArtist(
  { artist, albums, mbid }: { artist: string; albums: string[]; mbid?: string | null },
  pauseMs = PAUSE_MS,
): Promise<About | null> {
  const id = mbid ?? (await artistId(artist, albums, pauseMs));
  return id ? article("artist", id, pauseMs) : null;
}

export async function aboutAlbum(artist: string, album: string, pauseMs = PAUSE_MS): Promise<About | null> {
  const found = await releaseGroup(artist, album, pauseMs);
  return found ? article("release-group", found.id, pauseMs) : null;
}
