import { extname } from "node:path";
import { ApiError, badRequest } from "@/lib/api-error";
import { resolveSafe } from "@/lib/safe-path";

/** The absolute path of something in the library, from what a client sent. */
export function libraryPath(relative: string): string {
  const resolved = resolveSafe(relative);
  if (!resolved) throw badRequest("Invalid path");
  return resolved;
}

/** Likewise for a track to retag: writing ID3 into any other container damages it. */
export function mp3Path(relative: string): string {
  const resolved = libraryPath(relative);
  if (extname(resolved).toLowerCase() !== ".mp3") throw new ApiError("Only MP3 tags can be edited", 415);
  return resolved;
}
