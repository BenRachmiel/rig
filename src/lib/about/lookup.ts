import { cleanFilename } from "@/lib/folder-name";
import type { Relation } from "@/lib/discover/store";
import { linkedPage } from "@/lib/discover/relations";
import { buildArtistSearchUrl, escapeLucene, fetchMusicBrainzInTurn, MB_BASE, type Entity, type Turn } from "@/lib/musicbrainz";
import { wikimediaQuery, WIKIDATA_API, WIKIDATA_ITEM } from "@/lib/wikimedia";

const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
/** How many of an artist's albums are tried to tell them from others of the name. */
const ALBUMS_TRIED = 2;
/** Enough to see every namesake: a match is only taken when it is the only one. */
const SEARCH_LIMIT = 100;

/** The introduction of a Wikipedia article, with what its licence asks to be shown. */
export interface Article {
  title: string;
  url: string;
  text: string;
}

/** An artist or album that MusicBrainz was sure of. Its links are kept by id, apart from this. */
export interface Found {
  entity: Entity;
  mbid: string;
  article: Article | null;
}

/** What a page shows. */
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

/** MusicBrainz writes typographic quotes and dashes where files have the plain ones. */
const plain = (s: string) => s.replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―−]/g, "-");

/**
 * A name without the edition in brackets after it: "(Deluxe) [Remastered]" and the like. Other
 * brackets stay, as they can tell albums apart: "Weezer (Green Album)".
 */
const EDITION = /(\s*[([][^)\]]*\b(deluxe|remaster(ed)?|expanded|anniversary|edition|bonus|version|reissue)\b[^)\]]*[)\]])+\s*$/i;
export const withoutEdition = (name: string) => name.replace(EDITION, "") || name;

/** Library names are folder names, which drop some characters, so both sides are compared as folders. */
const key = (name: string) => cleanFilename(plain(name)).toLowerCase();
export const same = (name: string, folder: string) => key(name) === key(folder);
const isArtist = (artist: Named, folder: string) =>
  [artist, ...(artist.aliases ?? [])].some((a) => same(a.name, folder));

type Credit = NonNullable<ReleaseGroup["artist-credit"]>[number];

/**
 * The albums of this name by the artist: by id when it is known, else by anyone of the name.
 * Each comes with those of its credits that are the artist.
 */
async function releaseGroups(artist: string, album: string, artistMbid: string | null, turn?: Turn) {
  const by = artistMbid ? `arid:${artistMbid}` : `artist:"${escapeLucene(artist)}"`;
  const query = `releasegroup:"${escapeLucene(album)}" AND ${by}`;
  const found = (await fetchMusicBrainzInTurn(
    `${MB_BASE}/release-group?query=${encodeURIComponent(query)}&fmt=json&limit=${SEARCH_LIMIT}`,
    turn,
  )) as { "release-groups"?: ReleaseGroup[] };
  const meant = (c: Credit) => (artistMbid ? c.artist.id === artistMbid : same(c.name, artist) || isArtist(c.artist, artist));
  return (found["release-groups"] ?? [])
    .filter((g) => same(g.title, album))
    .map((g) => ({ ...g, by: (g["artist-credit"] ?? []).filter(meant).map((c) => c.artist.id) }))
    .filter((g) => g.by.length);
}

/**
 * The artist's id: their albums in the library say which of the namesakes they are. Without any
 * MusicBrainz knows, a name only one artist has. Null rather than a guess.
 */
export async function artistId(artist: string, albums: string[], turn?: Turn): Promise<string | null> {
  let possible: string[] | null = null;
  for (const album of albums.slice(0, ALBUMS_TRIED)) {
    const ids = [...new Set((await releaseGroups(artist, album, null, turn)).flatMap((g) => g.by))];
    if (!ids.length) continue;
    possible = possible ? possible.filter((id) => ids.includes(id)) : ids;
    if (possible.length <= 1) return possible[0] ?? null;
  }
  if (possible) return null;

  const found = (await fetchMusicBrainzInTurn(buildArtistSearchUrl(artist, SEARCH_LIMIT), turn)) as { artists?: Named[] };
  const namesakes = (found.artists ?? []).filter((a) => isArtist(a, artist));
  return namesakes.length === 1 ? namesakes[0].id : null;
}

/**
 * The release group meant by an artist's album folder, an album before a single or EP. Null when the
 * artist is not known and artists of one name each have an album of this one.
 */
export async function albumId(artist: string, album: string, artistMbid: string | null, turn?: Turn): Promise<string | null> {
  let found = await releaseGroups(artist, album, artistMbid, turn);
  // The folder as it is named comes first: brackets can be part of a title
  if (!found.length && withoutEdition(album) !== album) found = await releaseGroups(artist, withoutEdition(album), artistMbid, turn);
  if (!artistMbid && new Set(found.flatMap((g) => g.by)).size > 1) return null;
  return (found.find((g) => g["primary-type"] === "Album") ?? found[0])?.id ?? null;
}

/** Where else to read, from what MusicBrainz links to. */
export function linksOf(entity: Entity, mbid: string, relations: Relation[]): About["links"] {
  const links = [{ label: "MusicBrainz", url: `${MB_SITE}/${entity}/${mbid}` }];
  for (const [type, label] of Object.entries(LINKS)) {
    // Anyone can edit these, so only web addresses are passed on
    const url = relations.find((r) => r.type === type && /^https?:\/\//.test(r.url?.resource ?? ""))?.url?.resource;
    if (url) links.push({ label, url });
  }
  return links;
}

/** MusicBrainz links to Wikidata, which knows the article's name. */
export async function article(relations: Relation[]): Promise<Article | null> {
  const item = linkedPage(relations, "wikidata", WIKIDATA_ITEM);
  if (!item) return null;

  const wikidata = await wikimediaQuery<{ entities?: Record<string, { sitelinks?: { enwiki?: { title: string } } }> }>(
    WIKIDATA_API,
    { action: "wbgetentities", ids: item, props: "sitelinks", sitefilter: "enwiki" },
  );
  const title = wikidata.entities?.[item]?.sitelinks?.enwiki?.title;
  if (!title) return null;

  const wikipedia = await wikimediaQuery<{ query?: { pages?: { extract?: string; fullurl?: string }[] } }>(WIKIPEDIA_API, {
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
