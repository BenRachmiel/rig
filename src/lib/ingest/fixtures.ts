/** Inbox pieces for tests. */
import type { Candidate, InboxFolder, InboxTrack, TrackTags } from "./types";

const NO_TAGS: TrackTags = {
  title: null, artist: null, albumArtist: null, album: null, year: null, genre: null, track: null, disc: null,
};

export const track = (id: string, file: string, sec: number, tags: Partial<TrackTags> = {}, more: Partial<InboxTrack> = {}): InboxTrack => ({
  id, file, sec, kbps: 320, size: 1, mtimeMs: 1, hasArt: false, lyrics: null, tags: { ...NO_TAGS, ...tags }, ...more,
});

export const folder = (id: string, path: string, tracks: InboxTrack[], images: string[] = [], other: string[] = []): InboxFolder => ({
  id, path, tracks, other, images: images.map((name) => ({ id: name.split(":")[0], file: name.split(":")[1], size: 1, mtimeMs: 1 })),
});

export const candidate = (id: string, artist: string, album: string, year: string, titles: [string, number][], more: Partial<Candidate> = {}): Candidate => ({
  id, artist, album, year, type: "Album", edition: "CD", releaseGroup: "rg-" + id, inLibrary: false,
  tracks: titles.map(([title, sec], i) => ({ position: "1-" + (i + 1), title, artist, sec })),
  ...more,
});
