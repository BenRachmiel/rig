import fs from "node:fs/promises";
import path from "node:path";
import { AUDIO_EXTS } from "@/lib/audio-ext";

/** Top-level folders that are not artists. Names starting with "." or "_" (staging) are skipped too. */
const NON_ARTISTS = new Set(["Various Artists"]);

export interface ArtistSample {
  artist: string;
  /** A track title to resolve the artist through; null when the folder holds no audio. */
  title: string | null;
}

/** "03 - Title.mp3" and "1-04 - Title.mp3" give "Title". */
export function titleOf(file: string): string {
  return path.basename(file, path.extname(file)).replace(/^(?:\d+-)?\d+ - /, "");
}

async function firstTitle(dir: string): Promise<string | null> {
  const entries = (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const track = entries.find((e) => e.isFile() && AUDIO_EXTS.has(path.extname(e.name).toLowerCase()));
  if (track) return titleOf(track.name);
  for (const e of entries.filter((e) => e.isDirectory())) {
    const title = await firstTitle(path.join(dir, e.name));
    if (title) return title;
  }
  return null;
}

export const artistFolders = async (root: string): Promise<string[]> =>
  (await fs.readdir(root, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && !/^[._]/.test(d.name) && !NON_ARTISTS.has(d.name))
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b));

/**
 * One entry per artist folder under `root`, with a sample track title. Folders are read one at a
 * time: the library sits on network storage and a burst of directory reads is not worth the speed.
 */
export async function sampleLibrary(root: string, signal?: AbortSignal): Promise<ArtistSample[]> {
  const samples: ArtistSample[] = [];
  for (const artist of await artistFolders(root)) {
    signal?.throwIfAborted();
    samples.push({ artist, title: await firstTitle(path.join(root, artist)) });
  }
  return samples;
}
