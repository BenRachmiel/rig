import fs from "node:fs/promises";
import path from "node:path";
import { AUDIO_EXTS } from "@/lib/audio-ext";

/** Whether there is any audio in or below `dir`. Server only. */
export async function hasAudio(dir: string): Promise<boolean> {
  const names = await fs.readdir(dir, { recursive: true });
  return names.some((name) => AUDIO_EXTS.has(path.extname(String(name)).toLowerCase()));
}
