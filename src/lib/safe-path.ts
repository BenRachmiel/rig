import { realpathSync } from "node:fs";
import path from "node:path";
import { MUSIC_DIR } from "./env";

const CONTROL_CHAR_RE = /[\x00-\x1f]/;

export function isInside(root: string, target: string): boolean {
  const fromRoot = path.relative(root, target);
  return fromRoot !== ".." && !fromRoot.startsWith(`..${path.sep}`);
}

/** Symlinks resolved as far as the path exists; the rest is yet to be created. */
function realPath(target: string): string {
  try {
    return realpathSync(/*turbopackIgnore: true*/ target);
  } catch (e) {
    const parent = path.dirname(target);
    if ((e as NodeJS.ErrnoException).code !== "ENOENT" || parent === target) throw e;
    return path.join(/*turbopackIgnore: true*/ realPath(parent), path.basename(target));
  }
}

export function resolveSafe(relativePath: string): string | null {
  if (CONTROL_CHAR_RE.test(relativePath)) return null;
  const resolved = path.resolve(MUSIC_DIR, relativePath);
  if (!isInside(MUSIC_DIR, resolved)) return null;
  // A link inside the library must not lead out of it
  try {
    return isInside(realPath(MUSIC_DIR), realPath(resolved)) ? resolved : null;
  } catch (e) {
    // ENOTDIR, ELOOP and the like: nothing usable there
    if ((e as NodeJS.ErrnoException).code) return null;
    throw e;
  }
}
