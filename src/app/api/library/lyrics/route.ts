import { NextRequest } from "next/server";
import { ApiError, badRequest, bodyOf, failAs, route } from "@/lib/api-error";
import { libraryPath, mp3Path } from "@/lib/library-path";
import { findLyrics, improveLyrics, lyricsById, trackOfLink } from "@/lib/lrclib";
import { lyricsInFile } from "@/lib/lyrics";
import { triggerRescan } from "@/lib/server-helpers";
import { writeLyrics } from "@/lib/tag-file";

async function readSong(filePath: string) {
  const mm = await import("music-metadata");
  const { common, format } = await mm.parseFile(filePath);
  return {
    song: { title: common.title ?? "", artist: common.artist ?? "", album: common.album ?? "", sec: Math.round(format.duration ?? 0) },
    had: lyricsInFile(common.lyrics),
  };
}

/** The lyrics at `link`, whatever the file is called or has already. `fileSec` is its length, to compare. */
async function picked(file: string, link: string, signal: AbortSignal) {
  const id = trackOfLink(link);
  if (!id) throw badRequest("Not a link to a track on LRCLIB");
  const { song } = await readSong(file);
  const lyrics = await failAs(502, () => lyricsById(id, signal));
  if (!lyrics) throw new ApiError("LRCLIB has no track at that link", 404);
  return Response.json({ lyrics, fileSec: song.sec });
}

/** Looks up lyrics for a file, or takes those at `link`, and returns them for review. Writes nothing. */
export const GET = route(async (request: NextRequest) => {
  const link = request.nextUrl.searchParams.get("link");
  if (link !== null) return picked(libraryPath(request.nextUrl.searchParams.get("file") ?? ""), link, request.signal);
  const { song, had } = await readSong(libraryPath(request.nextUrl.searchParams.get("file") ?? ""));
  if (!song.title || !song.artist) throw new ApiError("The file needs a title and an artist first", 422);
  const lyrics = await failAs(502, () => improveLyrics(had, () => findLyrics(song, request.signal)));
  return Response.json({ title: song.title, lyrics });
});

export const PUT = route(async (request: NextRequest) => {
  const { file, text } = await bodyOf(request);
  if (typeof file !== "string" || typeof text !== "string" || !text.trim()) throw badRequest("file and text required");
  await writeLyrics(mp3Path(file), text);
  triggerRescan();
  return Response.json({ ok: true });
});
