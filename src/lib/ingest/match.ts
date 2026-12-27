/** Fits the tracks of a rip to those of a release, without the model. */
import path from "node:path";
import { wordSet } from "./names";
import { isDiscFolder } from "./survey";
import type { Candidate, InboxFolder, InboxTrack } from "./types";

/** A length within this of MusicBrainz's is as good as a matching title. */
const CLOSE_SEC = 5;
/** Share of the words that makes two titles the same. */
const SAME_TITLE = 0.5;

const isClose = (track: InboxTrack, sec: number) => sec > 0 && Math.abs(track.sec - sec) <= CLOSE_SEC;

export function fits(track: InboxTrack, title: string, sec: number): boolean {
  if (isClose(track, sec)) return true;
  const wanted = wordSet(title);
  const have = wordSet(`${track.file} ${track.tags.title ?? ""}`);
  const shared = [...wanted].filter((w) => have.has(w)).length;
  return wanted.size > 0 && shared / wanted.size >= SAME_TITLE;
}

/** 1 for the same words, 0 for none in common. */
function likeness(a: Set<string>, b: Set<string>): number {
  const shared = [...a].filter((w) => b.has(w)).length;
  return shared ? shared / (a.size + b.size - shared) : 0;
}

/** The disc and track that the folder, the tags or the file name give. `no` is NaN without one. */
export function numbering(folder: InboxFolder, track: InboxTrack): { disc: number; no: number } {
  const named = /^(?:(\d+)-)?(\d+)/.exec(track.file);
  const no = parseInt(track.tags.track ?? named?.[2] ?? "", 10);
  const name = path.basename(folder.path);
  const disc = parseInt((isDiscFolder(name) ? /\d+$/.exec(name)![0] : (track.tags.disc ?? named?.[1])) ?? "1", 10);
  return { disc, no };
}

/** Where those numbers put a track, if the release has that position. */
function numberedPosition(folder: InboxFolder, track: InboxTrack, release: Pick<Candidate, "tracks">): string | undefined {
  const { disc, no } = numbering(folder, track);
  const positions = release.tracks.map((t) => t.position);
  // Else numbered straight through, over all discs
  return positions.find((p) => p === `${disc}-${no}`) ?? positions[no - 1];
}

export interface Match {
  /** Track ID -> position. */
  tracks: Record<string, string>;
  /** How many fit by title or length. The others only went by their number. */
  matched: number;
  /** Files the release has no place for. */
  unplaced: string[];
}

export function matchTracks(folders: InboxFolder[], release: Pick<Candidate, "tracks">): Match {
  const rip = folders.flatMap((folder) =>
    folder.tracks.map((track) => ({
      track,
      numbered: numberedPosition(folder, track, release),
      words: wordSet(track.tags.title ?? path.parse(track.file).name.replace(/^[\d\s.-]+/, "")),
    })),
  );
  const targets = release.tracks.map((t) => ({ ...t, words: wordSet(t.title) }));
  const pairs = rip.flatMap(({ track, numbered, words }) =>
    targets.flatMap(({ position, sec, words: wanted }) => {
      const title = likeness(words, wanted);
      const close = isClose(track, sec);
      const inPlace = numbered === position;
      // Many songs are about as long, so the length alone only counts with the number, or for want of a title
      if (title < SAME_TITLE && !(close && (inPlace || !words.size))) return [];
      return [{ id: track.id, position, score: title * 4 + (close ? 2 : 0) + (inPlace ? 1 : 0) }];
    }),
  );

  const tracks: Record<string, string> = {};
  const taken = new Set<string>();
  const place = (id: string, position: string) => {
    tracks[id] = position;
    taken.add(position);
  };
  for (const { id, position } of pairs.sort((a, b) => b.score - a.score)) {
    if (!(id in tracks) && !taken.has(position)) place(id, position);
  }
  const matched = taken.size;
  const unplaced: string[] = [];
  for (const { track, numbered } of rip.filter((r) => !(r.track.id in tracks))) {
    if (numbered && !taken.has(numbered)) place(track.id, numbered);
    else unplaced.push(track.file);
  }
  return { tracks, matched, unplaced };
}
