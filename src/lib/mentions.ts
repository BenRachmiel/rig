/** Finding the names of tracks and albums in running text, so that they can be played from it. */
import type { AlbumName } from "@/contexts/reverb-session-context";
import type { Track } from "@/lib/my-plays";

export interface Mention {
  name: string;
  kind: "track" | "album";
  play: () => void;
}

/** Everything by these names that can be played. */
export function mentionsOf(albums: AlbumName[], tracks: Track[], loadAlbum: (artist: string, album: string, index?: number) => void): Mention[] {
  return [
    ...albums.map(({ artist, name }) => ({ name, kind: "album" as const, play: () => loadAlbum(artist, name) })),
    ...tracks.map((t) => ({ name: t.song.title, kind: "track" as const, play: () => loadAlbum(t.album.artist, t.album.name, t.index) })),
  ];
}

/** A one-word album name shorter than this is too likely to be an ordinary word. */
const MIN_WORD = 6;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The text in pieces, with mentions marked. A track counts only in quotation marks, as Wikipedia
 * writes songs; an album as a whole word in its own capitals.
 */
export function findMentions(text: string, mentions: Mention[]): (string | { text: string; mention: Mention })[] {
  const patterns = mentions
    .filter((m) => m.kind === "track" || m.name.includes(" ") || m.name.length >= MIN_WORD)
    // The longer of two names that start alike
    .sort((a, b) => b.name.length - a.name.length)
    .map((mention) => ({
      mention,
      source: mention.kind === "track" ? `(?<=["“])${escape(mention.name)}(?=[,.]?["”])` : `(?<![\\p{L}\\p{N}])${escape(mention.name)}(?![\\p{L}\\p{N}])`,
    }));
  if (!patterns.length) return [text];

  const any = new RegExp(patterns.map((p) => `(${p.source})`).join("|"), "gu");
  const pieces: ReturnType<typeof findMentions> = [];
  let end = 0;
  for (const match of text.matchAll(any)) {
    const which = match.slice(1).findIndex((group) => group !== undefined);
    pieces.push(text.slice(end, match.index), { text: match[0], mention: patterns[which].mention });
    end = match.index + match[0].length;
  }
  pieces.push(text.slice(end));
  return pieces.filter((p) => p !== "");
}
