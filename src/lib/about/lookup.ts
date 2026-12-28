import { cleanFilename } from "@/lib/folder-name";
import type { Relation } from "@/lib/discover/store";
import { escapeLucene, fetchMusicBrainzInTurn, MB_BASE, USER_AGENT } from "@/lib/musicbrainz";

const WIKIDATA_ITEM = "https://www.wikidata.org/wiki/";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
const REQUEST_TIMEOUT_MS = 15_000;
/** How many of an artist's albums are tried to tell them from others of the name. */
const ALBUMS_TRIED = 2;
const SEARCH_LIMIT = 10;

/** The introduction of a Wikipedia article, with what its licence asks to be shown. */
export interface Article {
  title: string;
  url: string;
  text: string;
}

/** What is known of an artist or album that MusicBrainz was sure of. */
export interface About {
  article: Article | null;
  links: { label: string; url: string }[];
}

/** MusicBrainz relation types worth linking to, and what to call them. */
const LINKS: Record<string, string> = { "official homepage": "Official site", bandcamp: "Bandcamp", discogs: "Discogs" };
const MB_SITE = "https://musicbrainz.org";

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
export const same = (name: string, folder: string) => cleanFilename(name).toLowerCase() === folder.toLowerCase();
const isArtist = (artist: Named, folder: string) =>
  [artist, ...(artist.aliases ?? [])].some((a) => same(a.name, folder));

const musicbrainz = <T>(path: string, pauseMs?: number) =>
  fetchMusicBrainzInTurn(`${MB_BASE}${path}`, pauseMs) as Promise<T>;

async function wikimedia<T>(url: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${url}?${new URLSearchParams({ ...params, format: "json" })}`, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} returned ${res.status}`);
  return res.json();
}

/** The album of this name by an artist of this name, an album before a single or EP. */
async function releaseGroup(artist: string, album: string, pauseMs?: number): Promise<ReleaseGroup | null> {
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
export async function artistId(artist: string, albums: string[], pauseMs?: number): Promise<string | null> {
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

/** The entry's links elsewhere, one of which leads through Wikidata to an article. */
export async function describe(entity: "artist" | "release-group", id: string, relations: Relation[]): Promise<About> {
  const links = [{ label: "MusicBrainz", url: `${MB_SITE}/${entity}/${id}` }];
  for (const [type, label] of Object.entries(LINKS)) {
    // Anyone can edit these, so only web addresses are passed on
    const url = relations.find((r) => r.type === type && /^https?:\/\//.test(r.url?.resource ?? ""))?.url?.resource;
    if (url) links.push({ label, url });
  }
  return { article: await article(relations), links };
}

/** MusicBrainz links to Wikidata, which knows the article's name. */
async function article(relations: Relation[]): Promise<Article | null> {
  const item = relations
    .find((r) => r.type === "wikidata" && r.url?.resource.startsWith(WIKIDATA_ITEM))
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

export async function aboutAlbum(
  artist: string,
  album: string,
  { known = undefined as string | undefined, pauseMs = undefined as number | undefined } = {},
): Promise<About | null> {
  const id = known ?? (await releaseGroup(artist, album, pauseMs))?.id;
  if (!id) return null;
  const { relations } = await musicbrainz<{ relations?: Relation[] }>(`/release-group/${id}?inc=url-rels&fmt=json`, pauseMs);
  return describe("release-group", id, relations ?? []);
}
