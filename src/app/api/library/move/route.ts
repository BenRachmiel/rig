import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { ApiError, badRequest, bodyOf, route } from "@/lib/api-error";
import { libraryPath } from "@/lib/library-path";
import { withLibraryLock } from "@/lib/library-lock";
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

/** Brings the cover art after a track that moved to `toDir`, and removes the folders left empty. */
async function tidyUp(fromDir: string, toDir: string | null) {
  const root = libraryPath("");
  if (toDir && fromDir !== root && fromDir !== toDir) await moveCovers(fromDir, toDir);
  for (let dir = fromDir; dir !== root; dir = path.dirname(dir)) {
    if ((await fs.readdir(dir)).length > 0) break;
    await fs.rmdir(dir);
  }
}

export const POST = route(async (request: NextRequest) => {
  const { from, to } = await bodyOf(request);
  if (typeof from !== "string" || typeof to !== "string" || !from || !to) throw badRequest("from and to required");
  const resolvedFrom = libraryPath(from);
  const resolvedTo = libraryPath(to);

  const ext = path.extname(resolvedFrom).toLowerCase();
  const isTrack = AUDIO_EXTS.has(ext);
  // Anything else would drop the track out of the library
  if (isTrack && path.extname(resolvedTo).toLowerCase() !== ext) {
    throw badRequest("A move cannot change the audio extension");
  }

  // Nothing else may change the files between the checks and the move
  await withLibraryLock(async () => {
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
    if (taken) throw new ApiError("Destination already exists", 409);

    // Create target parent directory
    await fs.mkdir(path.dirname(resolvedTo), { recursive: true });

    // Move
    await fs.rename(resolvedFrom, resolvedTo);

    try {
      await tidyUp(path.dirname(resolvedFrom), isTrack ? path.dirname(resolvedTo) : null);
    } catch (e) {
      // The move itself is done, and preamp has to hear of it
      console.error(`tidying up after moving ${from}:`, e);
    }
  });

  // Trigger Preamp rescan
  triggerRescan();

  return Response.json({ ok: true });
});
