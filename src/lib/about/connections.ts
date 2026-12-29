/** Who an artist is tied to, and what of theirs the library does not have. */
import { withoutEdition } from "./lookup";
import { cleanFilename } from "@/lib/folder-name";
import { fetchMusicBrainzInTurn, MB_BASE, nextTicket, type Turn } from "@/lib/musicbrainz";

export interface Connection {
  mbid: string;
  name: string;
  /** What they are to the artist. */
  why: string;
}

export interface Release {
  mbid: string;
  title: string;
  year: string;
}

export interface Ties {
  connections: Connection[];
  releases: Release[];
}

interface Relation {
  type: string;
  direction?: "forward" | "backward";
  artist?: { id: string; name: string };
}

interface ReleaseGroup {
  id: string;
  title: string;
  "first-release-date"?: string;
  "secondary-types"?: string[];
}

const PAGE = 100;
/** Enough for any discography worth listing. */
const MAX_PAGES = 3;

/** What the other artist is, by the relationship's type and which way it points. Others are left out. */
const WHY: Record<string, { backward: string; forward: string }> = {
  "member of band": { backward: "Member", forward: "Member of" },
  subgroup: { backward: "Offshoot", forward: "Offshoot of" },
  "supporting musician": { backward: "Supporting musician", forward: "Has played with" },
  collaboration: { backward: "Collaborator", forward: "Collaboration" },
};

export function connectionsIn(relations: Relation[]): Connection[] {
  const found = new Map<string, Connection>();
  for (const { type, direction, artist } of relations) {
    const why = WHY[type]?.[direction ?? "forward"];
    if (why && artist && !found.has(artist.id)) found.set(artist.id, { mbid: artist.id, name: artist.name, why });
  }
  return [...found.values()];
}

/** Albums and EPs proper, newest first: no compilations, live records and the like. */
export function releasesIn(groups: ReleaseGroup[]): Release[] {
  return groups
    .filter((g) => !g["secondary-types"]?.length && g["first-release-date"])
    .sort((a, b) => b["first-release-date"]!.localeCompare(a["first-release-date"]!))
    .map((g) => ({ mbid: g.id, title: g.title, year: g["first-release-date"]!.slice(0, 4) }));
}

/** A title without its edition, punctuation or case: folders say "(Remastered)" and the like. */
const bare = (title: string) =>
  withoutEdition(cleanFilename(title)).replace(/[^\p{L}\p{N}]/gu, "").toLowerCase() || title;

export function missingFrom(releases: Release[], albums: string[]): Release[] {
  const held = new Set(albums.map(bare));
  return releases.filter((r) => !held.has(bare(r.title)));
}

export async function tiesOf(artist: string, turn: Turn = { order: nextTicket() }): Promise<Ties> {
  const { relations = [] } = (await fetchMusicBrainzInTurn(`${MB_BASE}/artist/${artist}?inc=artist-rels&fmt=json`, turn)) as {
    relations?: Relation[];
  };
  const groups: ReleaseGroup[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const found = (await fetchMusicBrainzInTurn(
      `${MB_BASE}/release-group?artist=${artist}&type=album|ep&limit=${PAGE}&offset=${page * PAGE}&fmt=json`,
      turn,
    )) as { "release-groups"?: ReleaseGroup[]; "release-group-count"?: number };
    groups.push(...(found["release-groups"] ?? []));
    if (groups.length >= (found["release-group-count"] ?? 0)) break;
  }
  return { connections: connectionsIn(relations), releases: releasesIn(groups) };
}
