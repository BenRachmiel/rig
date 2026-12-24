/** Reads what is waiting in the inbox. Never writes. Server only. */
import fs from "node:fs/promises";
import path from "node:path";
import { AUDIO_EXTS } from "@/lib/audio-ext";
import type { InboxFile, InboxFolder, InboxTrack } from "./types";

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const DISC_FOLDER = /^(cd|disc|disk)\s*\d+$/i;
/** Another copier leaves this in the inbox while it works. */
const BUSY_MARKER = ".migration-in-progress";
/** A folder that changed this recently may still be downloading. */
const SETTLE_MS = 2 * 60 * 1000;
/** With more than this the answer gets long enough for the model to slip. */
const MAX_AUDIO_FOLDERS = 10;

export interface Survey {
  folders: InboxFolder[];
  /** Not offered to the model, and why. */
  ignored: { path: string; reason: string }[];
}

const LRC_LINE = /^\s*\[\d+:\d+/m;

export const isDiscFolder = (name: string) => DISC_FOLDER.test(name);
const extension = (name: string) => path.extname(name).toLowerCase();

async function fileInfo(dir: string, file: string): Promise<Omit<InboxFile, "id">> {
  const { size, mtimeMs } = await fs.stat(path.join(/*turbopackIgnore: true*/ dir, file));
  return { file, size, mtimeMs };
}

async function readTrack(dir: string, file: string): Promise<Omit<InboxTrack, "id">> {
  const mm = await import("music-metadata");
  const { common, format } = await mm.parseFile(path.join(/*turbopackIgnore: true*/ dir, file));
  const count = ({ no, of }: { no: number | null; of: number | null }) => (no ? (of ? `${no}/${of}` : String(no)) : null);
  return {
    ...(await fileInfo(dir, file)),
    sec: Math.round(format.duration ?? 0),
    kbps: Math.round((format.bitrate ?? 0) / 1000),
    hasArt: !!common.picture?.length,
    lyrics: !common.lyrics?.length
      ? null
      : common.lyrics.some((l) => l.syncText.length || LRC_LINE.test(l.text ?? "")) ? "synced" : "plain",
    tags: {
      title: common.title ?? null,
      artist: common.artist ?? null,
      albumArtist: common.albumartist ?? null,
      album: common.album ?? null,
      year: common.year ?? null,
      genre: common.genre?.[0] ?? null,
      track: count(common.track),
      disc: count(common.disk),
    },
  };
}

async function directories(root: string, dir = ""): Promise<string[]> {
  const entries = await fs.readdir(path.join(/*turbopackIgnore: true*/ root, dir), { withFileTypes: true });
  const children = entries.filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => path.join(dir, e.name));
  const below = await Promise.all(children.map((child) => directories(root, child)));
  return [...children, ...below.flat()].sort();
}

export async function surveyInbox(root: string, now = Date.now()): Promise<Survey> {
  const top = await fs.readdir(/*turbopackIgnore: true*/ root);
  if (top.includes(BUSY_MARKER)) throw new Error(`${BUSY_MARKER} is in the inbox: another copy is running, so nothing was read`);

  const folders: InboxFolder[] = [];
  const ignored: Survey["ignored"] = top
    .filter((name) => AUDIO_EXTS.has(extension(name)))
    .map((name) => ({ path: name, reason: "Loose file: put it in a folder named after its album" }));
  let trackCount = 0;
  let imageCount = 0;
  let audioFolders = 0;
  let lastParent = "";

  for (const dir of await directories(root)) {
    const full = path.join(/*turbopackIgnore: true*/ root, dir);
    const names = (await fs.readdir(full, { withFileTypes: true }))
      .filter((e) => e.isFile() && !e.name.startsWith("."))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    const audio = names.filter((n) => AUDIO_EXTS.has(extension(n)));
    const pictures = names.filter((n) => IMAGE_EXTS.has(extension(n)));
    const ignore = (reason: string) => ignored.push({ path: dir, reason });

    const parent = path.dirname(dir);
    const isDisc = parent !== "." && isDiscFolder(path.basename(dir));
    if (parent !== "." && !isDisc) {
      // Booklet scans and the like go unmentioned
      if (audio.length) ignore("Already in Artist/Album form, so it may be another tool's copy");
      continue;
    }
    if (!audio.length && !pictures.length) continue;
    if (now - (await fs.stat(full)).mtimeMs < SETTLE_MS) {
      ignore("Changed in the last two minutes, so it may still be arriving");
      continue;
    }
    if (audio.some((n) => extension(n) !== ".mp3")) {
      ignore("Has audio other than MP3");
      continue;
    }
    // Discs of one album stay together, whatever the limit
    if (audio.length && audioFolders >= MAX_AUDIO_FOLDERS && !(isDisc && parent === lastParent)) {
      ignore("Next batch: scan again after these");
      continue;
    }

    const tracks: InboxTrack[] = [];
    try {
      for (const name of audio) tracks.push({ id: `T${trackCount + tracks.length + 1}`, ...(await readTrack(full, name)) });
    } catch (e) {
      ignore(`A track could not be read: ${e instanceof Error ? e.message : e}`);
      continue;
    }
    trackCount += tracks.length;
    if (audio.length) audioFolders++;
    lastParent = parent;
    const images = await Promise.all(pictures.map((name) => fileInfo(full, name)));
    folders.push({
      id: `F${folders.length + 1}`,
      path: dir,
      tracks,
      images: images.map((image) => ({ id: `C${++imageCount}`, ...image })),
      other: names.filter((n) => !audio.includes(n) && !pictures.includes(n)),
    });
  }
  return { folders, ignored };
}
