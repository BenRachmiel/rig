/**
 * Carries out an approved album: build the finished folder next to the originals, check it, move it
 * into the library in one step, and only then remove the originals. Server only.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { MUSIC_DIR } from "@/lib/env";
import { imageType } from "@/lib/image-type";
import { parseLrc } from "@/lib/lyrics";
import { resolveSafe } from "@/lib/safe-path";
import { copyTagged } from "@/lib/tag-file";
import { pathName } from "./names";
import { BUSY_MARKER } from "./survey";
import type { InboxFile, InboxFolder, StagedAlbum, StagedTrack } from "./types";

const ARCHIVE_TIMEOUT_MS = 60_000;

async function find(dir: string, name: string): Promise<string | null> {
  const names = await fs.readdir(dir).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  return names.find((n) => n.toLowerCase() === name.toLowerCase()) ?? null;
}

/** The album's folder in the library, however it is capitalised. */
export async function findExisting(artist: string, album: string): Promise<string | null> {
  const artistDir = await find(MUSIC_DIR, pathName(artist));
  if (!artistDir) return null;
  const albumDir = await find(path.join(/*turbopackIgnore: true*/ MUSIC_DIR, artistDir), pathName(album));
  return albumDir && `${artistDir}/${albumDir}`;
}

async function loadCover(
  album: StagedAlbum, folders: InboxFolder[], inbox: string, upload?: Buffer,
): Promise<{ image: Buffer; mime: string } | null> {
  if (album.cover === "none") return null;
  let image: Buffer;
  if (album.cover === "upload") {
    if (!upload) throw new Error("The uploaded cover is gone: upload it again");
    image = upload;
  } else if (album.cover === "archive") {
    const url = `https://coverartarchive.org/release-group/${album.releaseGroup}/front-1200`;
    const res = await fetch(url, { signal: AbortSignal.timeout(ARCHIVE_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`The Cover Art Archive has no cover (${res.status}): choose another`);
    image = Buffer.from(await res.arrayBuffer());
  } else if (album.cover === "embedded") {
    const tracks = folders.flatMap((f) => f.tracks.map((t) => ({ t, file: path.join(inbox, f.path, t.file) })));
    const source = tracks.find(({ t }) => t.hasArt && album.tracks.some((s) => s.id === t.id));
    if (!source) throw new Error("No track has embedded art");
    const mm = await import("music-metadata");
    image = Buffer.from((await mm.parseFile(source.file)).common.picture![0].data);
  } else {
    const folder = folders.find((f) => f.images.some((i) => i.id === album.cover))!;
    image = await fs.readFile(path.join(inbox, folder.path, folder.images.find((i) => i.id === album.cover)!.file));
  }
  const mime = imageType(image);
  if (!mime) throw new Error("The cover is not a JPEG, PNG or WebP image");
  return { image, mime };
}

/** Reads the finished file back with a different parser than the one that wrote it. */
async function verifyTags(file: string, { after, lyrics }: StagedTrack, cover: Buffer | null) {
  const mm = await import("music-metadata");
  const { common } = await mm.parseFile(file);
  const [written] = common.lyrics ?? [];
  const lines = parseLrc(lyrics?.text ?? "");
  const good =
    common.title === after.title && common.artist === after.artist && common.album === after.album &&
    common.albumartist === after.albumArtist && (common.year ?? null) === after.year &&
    `${common.track.no}/${common.track.of}` === after.track && `${common.disk.no}/${common.disk.of}` === after.disc &&
    (!lines.length || written?.syncText.length === lines.length) &&
    (!lyrics?.text || lines.length > 0 || written?.text === lyrics.text) &&
    (!cover || Buffer.from(common.picture?.[0]?.data ?? []).equals(cover));
  if (!good) throw new Error(`The tags of ${path.basename(file)} did not come out as planned`);
}

async function assertUnchanged(file: string, seen: InboxFile) {
  const now = await fs.stat(file);
  if (now.size !== seen.size || now.mtimeMs !== seen.mtimeMs) {
    throw new Error(`${seen.file} changed since the scan: scan again`);
  }
}

export async function importAlbum(
  album: StagedAlbum,
  folders: InboxFolder[],
  inbox: string,
  progress: (done: number, total: number) => void,
  upload?: Buffer,
): Promise<{ leftovers: string[] }> {
  if (album.problems.length) throw new Error(album.problems[0]);
  const dest = resolveSafe(album.dest);
  if (!dest) throw new Error("Invalid destination");
  if ((await fs.readdir(inbox)).includes(BUSY_MARKER)) {
    throw new Error(`${BUSY_MARKER} is in the inbox: another copy is running, so nothing was imported`);
  }
  const taken = await findExisting(album.artist, album.album);
  if (taken) throw new Error(`${taken} is already in the library`);
  const seen = new Map(folders.flatMap((f) => [...f.tracks, ...f.images].map((x) => [`${f.path}/${x.file}`, x] as [string, InboxFile])));
  const cover = await loadCover(album, folders, inbox, upload);

  // In the inbox, because a rename only works within one filesystem; the scan skips dot folders
  const work = path.join(inbox, `.rig-import-${randomBytes(8).toString("hex")}`);
  await fs.mkdir(work);
  try {
    for (const [i, track] of album.tracks.entries()) {
      progress(i, album.tracks.length);
      const source = path.join(inbox, track.from);
      const target = path.join(work, track.to);
      await assertUnchanged(source, seen.get(track.from)!);
      try {
        await copyTagged(source, target, { ...track.after }, cover, track.lyrics?.text || null);
        await verifyTags(target, track, cover?.image ?? null);
      } catch (e) {
        throw new Error(`${track.from}: ${(e as Error).message}`, { cause: e });
      }
    }
    if (cover) await fs.writeFile(path.join(work, "cover.jpg"), cover.image, { flush: true });
    await fs.mkdir(path.dirname(dest), { recursive: true });
    // Fails if something with files in it has appeared there since
    await fs.rename(work, dest);
  } catch (e) {
    await fs.rm(work, { recursive: true, force: true });
    throw e;
  }

  // The album is in the library from here on, so what cannot be removed is reported, not fatal
  const loose = folders.find((f) => !f.tracks.length && f.images.some((i) => i.id === album.cover));
  const used = folders.flatMap((f) => f.images.filter((i) => i.id === album.cover).map((i) => `${f.path}/${i.file}`));
  const leftovers: string[] = [];
  for (const file of [...album.tracks.map((t) => t.from), ...used, ...album.deletes]) {
    const full = path.join(inbox, file);
    const scanned = seen.get(file);
    try {
      // Something downloaded again since it was copied is not what reached the library
      if (scanned) await assertUnchanged(full, scanned);
      await fs.rm(full);
    } catch (e) {
      console.error(`removing ${file}:`, e);
      leftovers.push(file);
    }
  }
  for (const dir of [...album.sources, ...(loose ? [loose.path] : [])]) await removeIfEmpty(inbox, dir);
  return { leftovers };
}

/** Then its parent, for CD1/CD2 folders. */
async function removeIfEmpty(inbox: string, dir: string) {
  if (dir === ".") return;
  try {
    await fs.rmdir(path.join(inbox, dir));
  } catch (e) {
    if (["ENOTEMPTY", "EEXIST", "ENOENT", "EACCES", "EPERM"].includes((e as NodeJS.ErrnoException).code ?? "")) return;
    throw e;
  }
  await removeIfEmpty(inbox, path.dirname(dir));
}
