import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { ApiError, badRequest, route } from "@/lib/api-error";
import { libraryPath } from "@/lib/library-path";
import { INGEST_DIR, MUSIC_DIR } from "@/lib/env";
import { AUDIO_EXTS } from "@/lib/audio-ext";
import { hasAudio } from "@/lib/has-audio";

export const GET = route(async (request: NextRequest) => {
  const resolved = libraryPath(request.nextUrl.searchParams.get("path") ?? "");
  const stat = await fs.stat(resolved).catch((e: NodeJS.ErrnoException) => {
    // Clients take a 404 to mean the name is free, so only when it is
    throw e.code === "ENOENT" ? new ApiError("Path not found", 404) : e;
  });
  if (!stat.isDirectory()) throw badRequest("Not a directory");

  const dirents = await fs.readdir(resolved, { withFileTypes: true });
  const listed = await Promise.all(
    dirents.map(async (d) => {
      const hidden = d.name.startsWith(".");
      // An artist can start with dots; other dot folders are housekeeping
      if (d.isDirectory()) return !hidden || hasAudio(path.join(resolved, d.name));
      return !hidden && AUDIO_EXTS.has(path.extname(d.name).toLowerCase());
    }),
  );
  // The inbox is not part of the library: /admin/import is where its files are seen
  const inbox = path.join(/*turbopackIgnore: true*/ MUSIC_DIR, INGEST_DIR);
  const entries = dirents
    .filter((d, i) => listed[i] && path.join(/*turbopackIgnore: true*/ resolved, d.name) !== inbox)
    .map((d) => ({
      name: d.name,
      type: d.isDirectory() ? ("directory" as const) : ("file" as const),
      path: path.relative(MUSIC_DIR, path.join(resolved, d.name)),
    }))
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  return Response.json({ entries });
});
