import { NextRequest } from "next/server";
import { badRequest, bodyOf, route } from "@/lib/api-error";
import { libraryPath, mp3Path } from "@/lib/library-path";
import { triggerRescan } from "@/lib/server-helpers";
import type { TagChanges } from "@/lib/id3";
import { writeTags } from "@/lib/tag-file";

export const GET = route(async (request: NextRequest) => {
  const file = request.nextUrl.searchParams.get("file");
  if (!file) throw badRequest("file param required");
  const resolved = libraryPath(file);
  const mm = await import("music-metadata");
  const { common, format } = await mm.parseFile(resolved);
  return Response.json({
    title: common.title ?? null,
    artist: common.artist ?? null,
    album: common.album ?? null,
    albumArtist: common.albumartist ?? null,
    genre: common.genre?.[0] ?? null,
    year: common.year ?? null,
    track: common.track?.no ?? null,
    trackTotal: common.track?.of ?? null,
    disc: common.disk?.no ?? null,
    duration: format.duration ? Math.round(format.duration) : null,
    bitrate: format.bitrate ? Math.round(format.bitrate / 1000) : null,
    hasCover: (common.picture?.length ?? 0) > 0,
  });
});

/** Null or "" removes the frame; anything else has to be a year, or the old one is lost for junk. */
function isYearValue(year: unknown): boolean {
  if (year === undefined || year === null || year === "") return true;
  return Number.isInteger(year) && (year as number) > 0 && (year as number) <= 9999;
}

export const PATCH = route(async (request: NextRequest) => {
  const { file, tags } = await bodyOf(request);
  if (typeof file !== "string" || !file || typeof tags !== "object" || !tags) throw badRequest("file and tags required");
  const changes = tags as TagChanges;
  if (!isYearValue(changes.year)) throw badRequest("year must be a whole number up to 9999");
  await writeTags(mp3Path(file), changes);
  triggerRescan();
  return Response.json({ ok: true });
});
