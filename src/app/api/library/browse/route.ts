import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { resolveSafe } from "@/lib/safe-path";
import { MUSIC_DIR } from "@/lib/env";
import { AUDIO_EXTS } from "@/lib/audio-ext";
import { hasAudio } from "@/lib/has-audio";

export async function GET(request: NextRequest) {
  const relativePath = request.nextUrl.searchParams.get("path") ?? "";
  const resolved = resolveSafe(relativePath);
  if (!resolved) {
    return Response.json({ error: "Invalid path" }, { status: 400 });
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isDirectory()) {
      return Response.json({ error: "Not a directory" }, { status: 400 });
    }

    const dirents = await fs.readdir(resolved, { withFileTypes: true });
    const listed = await Promise.all(
      dirents.map(async (d) => {
        const hidden = d.name.startsWith(".");
        // An artist can start with dots; other dot folders are housekeeping
        if (d.isDirectory()) return !hidden || hasAudio(path.join(resolved, d.name));
        return !hidden && AUDIO_EXTS.has(path.extname(d.name).toLowerCase());
      }),
    );
    const entries = dirents
      .filter((_, i) => listed[i])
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
  } catch {
    return Response.json({ error: "Path not found" }, { status: 404 });
  }
}
