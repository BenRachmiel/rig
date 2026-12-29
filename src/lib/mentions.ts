/** Finding the names of tracks and albums in running text, so that they can be played from it. */
import { sameAlbum, type AlbumName, type ReverbSession } from "@/contexts/reverb-session-context";
import type { Track } from "@/lib/my-plays";
import type { SongID3 } from "@/types/api";

export interface Mention {
  name: string;
  kind: "track" | "album";
  /** The one it is, or that it is on. */
  album: AlbumName;
  song?: SongID3;
  play: () => void;
  /** On its way, having been asked for. */
  pending?: boolean;
}

/** Everything by these names that can be played. */
export function mentionsOf(albums: AlbumName[], tracks: Track[], { loadAlbum, pending }: Pick<ReverbSession, "loadAlbum" | "pending">): Mention[] {
  const mention = (name: string, kind: Mention["kind"], album: AlbumName, index?: number, song?: SongID3) => ({
    name,
    kind,
    album,
    song,
    // A link that says play never pauses
    play: () => loadAlbum(album.artist, album.name, index, false),
    pending: sameAlbum(pending, album) && pending?.startIndex === index,
  });
  return [
    ...albums.map((album) => mention(album.name, "album", album)),
    ...tracks.map((t) => mention(t.song.title, "track", t.album, t.index, t.song)),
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
