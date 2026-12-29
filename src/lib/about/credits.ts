/** Who made an album and who put it out, as MusicBrainz has it for one of its releases. */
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

/** The release the credits are read from: the first official one. */
export interface Edition {
  /** YYYY[-MM[-DD]], or empty when unknown. */
  date: string;
  /** ISO 3166-1, or MusicBrainz's XW (worldwide) and XE (Europe); empty when unknown. */
  country: string;
  labels: { name: string; catalog: string }[];
}

/** What MusicBrainz calls a release that is on no label. */
const NO_LABEL = "[no label]";
/** The most MusicBrainz lists at once. */
const PAGE = 100;

interface Release {
  date?: string;
  country?: string;
  "label-info"?: { "catalog-number"?: string | null; label?: { name: string } | null }[];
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

/** Each label once, with the first catalogue number it gave the release. */
export function editionOf({ date, country, "label-info": info = [] }: Release): Edition {
  const labels = new Map<string, string>();
  for (const { label, "catalog-number": catalog } of info) {
    if (!label || label.name === NO_LABEL) continue;
    labels.set(label.name, labels.get(label.name) || catalog || "");
  }
  return { date: date ?? "", country: country ?? "", labels: [...labels].map(([name, catalog]) => ({ name, catalog })) };
}

/**
 * Dates are YYYY[-MM[-DD]], so they sort as text. Padded with what sorts after digits and dashes, a
 * vague date follows the exact ones it could stand for, and undated ones go last.
 */
export function earliestFirst(a: { date?: string }, b: { date?: string }) {
  const [x, y] = [a, b].map(({ date }) => (date ?? "").padEnd(10, "~"));
  return x < y ? -1 : x > y ? 1 : 0;
}

/** The credits and edition of a release group, read from its first official release. */
export async function releaseOf(releaseGroup: string, turn: Turn = { order: nextTicket() }): Promise<{ credits: Credit[]; edition: Edition } | null> {
  const releases: { id: string; date?: string }[] = [];
  for (;;) {
    const page = (await fetchMusicBrainzInTurn(
      `${MB_BASE}/release?release-group=${releaseGroup}&status=official&limit=${PAGE}&offset=${releases.length}&fmt=json`,
      turn,
    )) as { releases?: { id: string; date?: string }[]; "release-count"?: number };
    releases.push(...(page.releases ?? []));
    if (!page.releases?.length || releases.length >= (page["release-count"] ?? 0)) break;
  }
  const [first] = [...releases].sort(earliestFirst);
  if (!first) return null;
  const release = (await fetchMusicBrainzInTurn(
    `${MB_BASE}/release/${first.id}?inc=recordings+labels+artist-rels+recording-level-rels+work-rels+work-level-rels&fmt=json`,
    turn,
  )) as Release;
  return { credits: creditsIn(release), edition: editionOf(release) };
}
