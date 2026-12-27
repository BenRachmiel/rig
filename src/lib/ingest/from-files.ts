/** A track list made from the files themselves, for what MusicBrainz does not have. */
import path from "node:path";
import { guessAlbum } from "./candidates";
import { numbering } from "./match";
import type { Candidate, InboxFolder } from "./types";

const LEADING_NUMBER = /^(?:\d+-)?\d+(?:\s*[-._)]\s*|\s+)/;

/** `tracks` maps track IDs to positions, as a plan does. Nothing is made up: what is unknown stays empty. */
export function editionFromFiles(folders: InboxFolder[]): {
  release: Omit<Candidate, "id">;
  tracks: Record<string, string>;
} {
  const rip = folders.flatMap((folder) => folder.tracks.map((track) => ({ track, ...numbering(folder, track) })));
  const numbered = rip.every((t) => t.no > 0) && new Set(rip.map((t) => `${t.disc}-${t.no}`)).size === rip.length;
  const onDisc = new Map<number, number>();
  const placed = rip.map(({ track, disc, no }) => {
    onDisc.set(disc, (onDisc.get(disc) ?? 0) + 1);
    return { track, disc, no: numbered ? no : onDisc.get(disc)! };
  });
  placed.sort((a, b) => a.disc - b.disc || a.no - b.no);

  const guess = guessAlbum(folders[0]);
  const artists = new Set(rip.flatMap(({ track }) => track.tags.albumArtist ?? track.tags.artist ?? []));
  const [first] = artists;
  // Differing artists leave it to the owner; no artist tags at all leave the folder's name
  const artist = artists.size > 1 ? "" : (first ?? guess.artist ?? "");

  return {
    release: {
      releaseGroup: null,
      type: "Album",
      edition: "From the files",
      artist,
      album: guess.album,
      year: String(rip.find((t) => t.track.tags.year)?.track.tags.year ?? ""),
      inLibrary: false,
      warning: numbered ? undefined : "Track numbers are missing or repeat, so the files are numbered in name order",
      tracks: placed.map(({ track, disc, no }) => ({
        position: `${disc}-${no}`,
        title: track.tags.title ?? (path.parse(track.file).name.replace(LEADING_NUMBER, "") || path.parse(track.file).name),
        artist: track.tags.artist ?? artist,
        sec: 0,
      })),
    },
    tracks: Object.fromEntries(placed.map(({ track, disc, no }) => [track.id, `${disc}-${no}`])),
  };
}
