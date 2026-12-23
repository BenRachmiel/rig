import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { resolveSafe } from "@/lib/safe-path";
import { triggerRescan } from "@/lib/server-helpers";
import { AUDIO_EXTS } from "@/lib/audio-ext";
import { hasAudio } from "@/lib/has-audio";

/** The folder art preamp picks up. */
const COVER_NAMES = ["cover.jpg", "cover.png", "folder.jpg", "folder.png", "front.jpg", "front.png"];

/** Takes the cover art along once the last track has left, without replacing any. */
async function moveCovers(fromDir: string, toDir: string) {
  if (await hasAudio(fromDir)) return;
  for (const name of await fs.readdir(fromDir)) {
    if (!COVER_NAMES.includes(name.toLowerCase())) continue;
    const source = path.join(/*turbopackIgnore: true*/ fromDir, name);
    try {
      await fs.copyFile(source, path.join(/*turbopackIgnore: true*/ toDir, name), fs.constants.COPYFILE_EXCL);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw e;
    }
    await fs.unlink(source);
  }
}

export async function POST(request: NextRequest) {
  const { from, to } = (await request.json()) as { from: string; to: string };

  if (!from || !to) {
    return Response.json({ error: "from and to required" }, { status: 400 });
  }

  const resolvedFrom = resolveSafe(from);
  const resolvedTo = resolveSafe(to);

  if (!resolvedFrom || !resolvedTo) {
    return Response.json({ error: "Invalid path" }, { status: 400 });
  }

  const ext = path.extname(resolvedFrom).toLowerCase();
  const isTrack = AUDIO_EXTS.has(ext);
  // Anything else would drop the track out of the library
  if (isTrack && path.extname(resolvedTo).toLowerCase() !== ext) {
    return Response.json({ error: "A move cannot change the audio extension" }, { status: 400 });
  }

  try {
    // Ensure source exists
    await fs.access(resolvedFrom);

    // rename() silently replaces an existing file
    const taken = await fs.access(resolvedTo).then(
      () => true,
      (e: NodeJS.ErrnoException) => {
        if (e.code === "ENOENT") return false;
        throw e;
      },
    );
    if (taken) {
      return Response.json({ error: "Destination already exists" }, { status: 409 });
    }

    // Create target parent directory
    await fs.mkdir(path.dirname(resolvedTo), { recursive: true });

    // Move
    await fs.rename(resolvedFrom, resolvedTo);

    let parent = path.dirname(resolvedFrom);
    const musicDirResolved = resolveSafe("");
    if (isTrack && parent !== musicDirResolved && parent !== path.dirname(resolvedTo)) {
      await moveCovers(parent, path.dirname(resolvedTo));
    }

    // Clean up empty parent directories
    while (parent !== musicDirResolved && parent.length > (musicDirResolved?.length ?? 0)) {
      const entries = await fs.readdir(parent);
      if (entries.length > 0) break;
      await fs.rmdir(parent);
      parent = path.dirname(parent);
    }

    // Trigger Preamp rescan
    triggerRescan();

    return Response.json({ ok: true });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Move failed" },
      { status: 500 }
    );
  }
}
