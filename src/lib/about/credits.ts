/** Who made an album, from the relationships MusicBrainz keeps on one of its releases. */
import { fetchMusicBrainzInTurn, MB_BASE, nextTicket, type Turn } from "@/lib/musicbrainz";

export interface Credit {
  mbid: string;
  name: string;
  roles: string[];
}

interface Relation {
  type: string;
  attributes?: string[];
  artist?: { id: string; name: string };
}

interface Release {
  relations?: Relation[];
  media?: { tracks?: { recording?: { relations?: (Relation & { work?: { relations?: Relation[] } })[] } }[] }[];
}

/** The order people are listed in: those heard, then those who shaped the sound, then the rest. */
const HEARD = 0;
const SHAPED = 1;
const WROTE = 2;
const OTHER = 3;
const ROLES: Record<string, [role: string, rank: number]> = {
  producer: ["producer", SHAPED],
  mix: ["mixing", SHAPED],
  recording: ["recording", SHAPED],
  engineer: ["engineer", SHAPED],
  arranger: ["arranger", SHAPED],
  "instrument arranger": ["arranger", SHAPED],
  conductor: ["conductor", SHAPED],
  composer: ["writing", WROTE],
  lyricist: ["writing", WROTE],
  writer: ["writing", WROTE],
  mastering: ["mastering", OTHER],
  "design/illustration": ["artwork", OTHER],
  "graphic design": ["artwork", OTHER],
  "art direction": ["artwork", OTHER],
  illustration: ["artwork", OTHER],
  photography: ["photography", OTHER],
};
/** Said of how someone played rather than what. */
const QUALIFIERS = new Set(["additional", "guest", "solo", "assistant", "co"]);

function rolesOf({ type, attributes = [] }: Relation): [string, number][] {
  if (attributes.includes("assistant")) return [];
  const what = attributes.filter((a) => !QUALIFIERS.has(a)).map((a) => a.replace(/ \(.*\)$/, ""));
  if (type === "instrument") return what.map((a) => [a, HEARD]);
  if (type === "vocal") return (what.length ? what : ["vocals"]).map((a) => [a, HEARD]);
  return ROLES[type] ? [ROLES[type]] : [];
}

/** Everyone credited on a release, its recordings or the works they are of, once each. */
export function creditsIn(release: Release): Credit[] {
  const recordings = release.media?.flatMap((m) => m.tracks?.flatMap((t) => t.recording?.relations ?? []) ?? []) ?? [];
  const relations = [...(release.relations ?? []), ...recordings, ...recordings.flatMap((r) => r.work?.relations ?? [])];
  const people = new Map<string, Credit & { rank: number; times: number }>();
  for (const relation of relations) {
    if (!relation.artist) continue;
    for (const [role, rank] of rolesOf(relation)) {
      const { id, name } = relation.artist;
      const person = people.get(id) ?? { mbid: id, name, roles: [], rank, times: 0 };
      people.set(id, person);
      if (!person.roles.includes(role)) person.roles.push(role);
      person.rank = Math.min(person.rank, rank);
      person.times++;
    }
  }
  return [...people.values()]
    .sort((a, b) => a.rank - b.rank || b.times - a.times)
    .map(({ mbid, name, roles }) => ({ mbid, name, roles }));
}

/** The credits of a release group, read from its first official release. */
export async function creditsOf(releaseGroup: string, turn: Turn = { order: nextTicket() }): Promise<Credit[] | null> {
  const { releases = [] } = (await fetchMusicBrainzInTurn(
    `${MB_BASE}/release?release-group=${releaseGroup}&status=official&limit=100&fmt=json`,
    turn,
  )) as { releases?: { id: string; date?: string }[] };
  // Dates are YYYY[-MM[-DD]], so they sort as text; undated ones go last
  const [first] = [...releases].sort((a, b) => (a.date || "9").localeCompare(b.date || "9"));
  if (!first) return null;
  const release = (await fetchMusicBrainzInTurn(
    `${MB_BASE}/release/${first.id}?inc=recordings+artist-rels+recording-level-rels+work-rels+work-level-rels&fmt=json`,
    turn,
  )) as Release;
  return creditsIn(release);
}
