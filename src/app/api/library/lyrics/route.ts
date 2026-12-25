import { extname } from "node:path";
import { NextRequest } from "next/server";
import { findLyrics, improveLyrics } from "@/lib/lrclib";
import { lyricsInFile } from "@/lib/lyrics";
import { resolveSafe } from "@/lib/safe-path";
import { triggerRescan } from "@/lib/server-helpers";
import { writeLyrics } from "@/lib/tag-file";

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

async function readSong(filePath: string) {
  const mm = await import("music-metadata");
  const { common, format } = await mm.parseFile(filePath);
  return {
    song: { title: common.title ?? "", artist: common.artist ?? "", album: common.album ?? "", sec: Math.round(format.duration ?? 0) },
    had: lyricsInFile(common.lyrics),
  };
}

/** Looks up lyrics for a file and returns them for review. Writes nothing. */
export async function GET(request: NextRequest) {
  const resolved = resolveSafe(request.nextUrl.searchParams.get("file") ?? "");
  if (!resolved) return Response.json({ error: "Invalid path" }, { status: 400 });

  let read: Awaited<ReturnType<typeof readSong>>;
  try {
    read = await readSong(resolved);
  } catch (e) {
    return Response.json({ error: message(e, "Failed to read tags") }, { status: 500 });
  }
  const { song, had } = read;
  if (!song.title || !song.artist) {
    return Response.json({ error: "The file needs a title and an artist first" }, { status: 422 });
  }

  try {
    const lyrics = await improveLyrics(had, () => findLyrics(song, request.signal));
    return Response.json({ title: song.title, lyrics });
  } catch (e) {
    return Response.json({ error: message(e, "Lyrics lookup failed") }, { status: 502 });
  }
}

export async function PUT(request: NextRequest) {
  const { file, text } = (await request.json()) as { file?: unknown; text?: unknown };
  if (typeof file !== "string" || typeof text !== "string" || !text.trim()) {
    return Response.json({ error: "file and text required" }, { status: 400 });
  }
  const resolved = resolveSafe(file);
  if (!resolved) return Response.json({ error: "Invalid path" }, { status: 400 });
  // Writing ID3 into any other container damages it
  if (extname(resolved).toLowerCase() !== ".mp3") {
    return Response.json({ error: "Only MP3 tags can be edited" }, { status: 415 });
  }

  try {
    await writeLyrics(resolved, text);
    triggerRescan();
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: message(e, "Failed to write lyrics") }, { status: 500 });
  }
}
