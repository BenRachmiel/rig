/** Checks a plan from the model, and turns a good one into what the owner gets to approve. */
import path from "node:path";
import { fits } from "./match";
import { albumFolder, namedAfter, trackFile } from "./names";
import type {
  AlbumEdits, Candidate, CoverOption, InboxFolder, LeftFolder, Plan, PlannedImport, StagedAlbum, TrackTags,
} from "./types";

/** Beyond this the difference is worth a look, even if the title fits. */
const FAR_SEC = 15;
/** Missing tracks to name before only counting them. */
const MAX_NAMED = 6;
const JUNK_EXTS = new Set([".txt", ".log", ".cue", ".nfo", ".m3u", ".m3u8", ".sfv", ".md5", ".ttml", ".yml", ".elrc"]);
const COVER_NAMES = ["cover", "front", "folder"];

export interface Inbox {
  folders: InboxFolder[];
  candidates: Candidate[];
}

export interface Verdict {
  /** The plan cannot be carried out. */
  errors: string[];
  /** It can, but something looks wrong. */
  doubts: string[];
}

export function checkPlan(plan: Plan, { folders, candidates }: Inbox): Verdict {
  const errors: string[] = [];
  const doubts: string[] = [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const images = new Set(folders.flatMap((f) => f.images.map((i) => i.id)));
  const seen = new Map<string, number>();
  const albums = new Set<string>();
  const mention = (id: string) => {
    if (!byId.has(id)) errors.push(`There is no folder ${id}`);
    seen.set(id, (seen.get(id) ?? 0) + 1);
  };

  for (const entry of plan.imports) {
    const name = entry.folders.join("+");
    entry.folders.forEach(mention);
    if (!entry.folders.length) errors.push("An import has no folders");
    const release = candidates.find((c) => c.id === entry.release);
    if (!release) {
      errors.push(`${name}: there is no candidate ${entry.release}`);
      continue;
    }
    if (release.inLibrary) errors.push(`${name}: ${release.id} is ALREADY IN LIBRARY, so leave the folder`);
    const key = `${release.artist}/${release.album}/${release.year}`;
    if (albums.has(key)) errors.push(`${name}: ${release.album} is imported twice`);
    albums.add(key);

    const tracks = entry.folders.flatMap((id) => byId.get(id)?.tracks ?? []);
    const unmapped = tracks.filter((t) => !(t.id in entry.tracks)).map((t) => t.id);
    if (unmapped.length) errors.push(`${name}: no position for ${unmapped.join(", ")}`);
    const foreign = Object.keys(entry.tracks).filter((id) => !tracks.some((t) => t.id === id));
    if (foreign.length) errors.push(`${name}: ${foreign.join(", ")} not in this import's folders`);
    const positions = Object.values(entry.tracks);
    if (new Set(positions).size < positions.length) errors.push(`${name}: two tracks have the same position`);
    for (const track of tracks) {
      const position = entry.tracks[track.id];
      if (!position) continue;
      const target = release.tracks.find((t) => t.position === position);
      if (!target) errors.push(`${track.id}: ${release.id} has no position ${position}`);
      else if (!fits(track, target.title, target.sec)) {
        doubts.push(`${track.id} "${track.file}" (${track.sec}s) does not look like ${position} "${target.title}" (${target.sec}s)`);
      }
    }
    if (entry.cover && !images.has(entry.cover) && !["upload", "embedded", "archive", "none"].includes(entry.cover)) {
      errors.push(`${name}: there is no image ${entry.cover}`);
    }
  }
  plan.leave.forEach((l) => mention(l.folder));
  for (const f of folders) {
    const times = seen.get(f.id) ?? 0;
    // Folders with only pictures are paired by name, not by the model
    if (f.tracks.length && times !== 1) errors.push(`${f.id} appears ${times} times instead of once`);
  }
  return { errors, doubts };
}

/**
 * The current plan with only the changed folders replaced, because a model that has to repeat a
 * whole plan gets parts of it wrong. An import that names no cover keeps the one in use; the
 * first plan never chooses.
 */
export function mergePlan(current: Plan | null, change: Plan): Plan {
  if (!current) return { ...change, imports: change.imports.map((i) => ({ ...i, cover: null })) };
  const touched = new Set([...change.imports.flatMap((i) => i.folders), ...change.leave.map((l) => l.folder)]);
  const imports = [
    ...current.imports.filter((i) => !i.folders.some((f) => touched.has(f))),
    ...change.imports.map((i) => ({
      ...i,
      cover: i.cover ?? current.imports.find((old) => old.folders[0] === i.folders[0])?.cover ?? null,
    })),
  ];
  const order = (i: Plan["imports"][0]) => Number(i.folders[0]?.slice(1));
  return {
    imports: imports.sort((a, b) => order(a) - order(b)),
    leave: [...current.leave.filter((l) => !touched.has(l.folder)), ...change.leave],
  };
}

/** `existing` is the album folder already in the library, if there is one. */
export type FindExisting = (artist: string, album: string) => Promise<string | null>;

const imageUrl = (id: string) => `/api/ingest/image?id=${id}`;

/** Every picture that could be the cover, the likeliest first. */
function coverOptions(folders: InboxFolder[], sources: InboxFolder[], release: Candidate, inboxDir: string, id: string, uploaded?: number) {
  const upload: CoverOption[] = uploaded
    ? [{ key: "upload", label: "Uploaded", url: `${imageUrl(`upload:${id}`)}&v=${uploaded}` }]
    : [];
  const own: CoverOption[] = sources
    .flatMap((f) => f.images.map((image) => ({ f, image })))
    .sort((a, b) => rank(a.image.file) - rank(b.image.file))
    .map(({ f, image }) => ({ key: image.id, label: `${f.path}/${image.file}`, url: imageUrl(image.id) }));
  const loose = folders
    .filter((f) => !f.tracks.length)
    .flatMap((f) => {
      const match = namedAfter(path.basename(f.path), release.artist, release.album, release.year);
      return f.images.map((image) => ({
        match,
        option: { key: image.id, label: `${f.path}/${image.file}`, url: imageUrl(image.id) },
      }));
    });
  const paired = loose.filter((l) => l.match === "yes").map((l) => l.option);
  const others = loose.filter((l) => l.match !== "yes").map((l) => l.option);
  const withArt = sources.flatMap((f) => f.tracks.filter((t) => t.hasArt).map((t) => `${f.path}/${t.file}`))[0];
  const embedded: CoverOption[] = withArt
    ? [{ key: "embedded", label: "Already in the files", url: `/api/library/cover?file=${encodeURIComponent(`${inboxDir}/${withArt}`)}` }]
    : [];
  const archive: CoverOption[] = release.releaseGroup
    ? [{ key: "archive", label: "Cover Art Archive", url: `https://coverartarchive.org/release-group/${release.releaseGroup}/front-500` }]
    : [];
  const none: CoverOption = { key: "none", label: "No cover", url: null };
  const usable = [...upload, ...own, ...paired, ...embedded, ...archive];
  return { best: (usable[0] ?? none).key, options: [...usable, ...others, none] };
}

function rank(file: string): number {
  const at = COVER_NAMES.indexOf(path.parse(file).name.toLowerCase());
  return at < 0 ? COVER_NAMES.length : at;
}

async function stageAlbum(
  entry: PlannedImport,
  { folders, candidates }: Inbox,
  edits: AlbumEdits,
  findExisting: FindExisting,
  inboxDir: string,
): Promise<StagedAlbum> {
  const release = candidates.find((c) => c.id === entry.release)!;
  const sources = folders.filter((f) => entry.folders.includes(f.id));
  const artist = edits.artist ?? release.artist;
  const album = edits.album ?? release.album;
  const year = edits.year ?? release.year;
  const genre = edits.genre ?? sources.flatMap((f) => f.tracks).find((t) => t.tags.genre)?.tags.genre ?? "";
  const discs = new Set(release.tracks.map((t) => t.position.split("-")[0])).size;
  const problems: string[] = [];
  const warnings: string[] = [];
  const named = (make: () => string) => {
    try {
      return make();
    } catch (e) {
      problems.push((e as Error).message);
      return "";
    }
  };

  if (release.warning) warnings.push(release.warning);
  if (!artist) problems.push("No artist");
  if (!album) problems.push("No album name");
  const dest = artist && album ? named(() => albumFolder(artist, album)) : "";
  const existing = dest && (await findExisting(artist, album));
  if (existing) problems.push(`${existing} is already in the library`);
  if (year && !/^\d{4}$/.test(year)) problems.push("The year must have four digits");
  if (!year) warnings.push("No year");

  const order = release.tracks.map((t) => t.position);
  const tracks = sources
    .flatMap((f) => f.tracks.map((track) => ({ f, track, position: entry.tracks[track.id] })))
    .sort((a, b) => order.indexOf(a.position) - order.indexOf(b.position))
    .map(({ f, track, position }) => {
      const target = release.tracks.find((t) => t.position === position)!;
      const [disc, no] = position.split("-");
      const title = edits.titles?.[track.id] ?? target.title;
      const onDisc = release.tracks.filter((t) => t.position.startsWith(`${disc}-`)).length;
      const after: TrackTags = {
        title,
        artist: target.artist === release.artist ? artist : target.artist,
        albumArtist: artist,
        album,
        year: year ? Number(year) : null,
        genre: genre || null,
        track: `${no}/${onDisc}`,
        disc: `${disc}/${discs}`,
      };
      if (!fits(track, target.title, target.sec)) {
        warnings.push(`"${track.file}" does not look like "${target.title}"`);
      } else if (target.sec && Math.abs(track.sec - target.sec) > FAR_SEC) {
        warnings.push(`"${target.title}" is ${Math.abs(track.sec - target.sec)}s ${track.sec > target.sec ? "longer" : "shorter"} than on MusicBrainz`);
      }
      return {
        id: track.id,
        from: `${f.path}/${track.file}`,
        to: named(() => trackFile(position, title, discs)),
        before: track.tags,
        after,
        sec: track.sec,
        expectedSec: target.sec,
        lyrics: null,
      };
    });
  if (tracks.some((t) => Buffer.byteLength(t.to) > 255)) problems.push("A file name is too long");
  const missing = release.tracks.filter((t) => !Object.values(entry.tracks).includes(t.position));
  if (missing.length) {
    const named = missing.slice(0, MAX_NAMED).map((t) => `${t.position} ${t.title}`).join(", ");
    warnings.push(`Not in this rip: ${named}${missing.length > MAX_NAMED ? ` and ${missing.length - MAX_NAMED} more` : ""}`);
  }

  const { best, options } = coverOptions(folders, sources, release, inboxDir, entry.folders[0], edits.uploaded);
  const cover = [edits.cover, entry.cover].find((key) => options.some((o) => o.key === key)) ?? best;
  if (cover === "none") warnings.push("No cover");

  return {
    id: entry.folders[0],
    sources: sources.map((f) => f.path),
    dest,
    artist,
    album,
    year,
    genre,
    releaseGroup: release.releaseGroup,
    cover,
    covers: options,
    tracks,
    deletes: sources.flatMap((f) => [
      ...f.images.filter((i) => i.id !== cover).map((i) => `${f.path}/${i.file}`),
      ...f.other.filter((name) => JUNK_EXTS.has(path.extname(name).toLowerCase())).map((name) => `${f.path}/${name}`),
    ]),
    warnings,
    problems,
    changes: [],
    status: "staged",
    error: null,
  };
}

export const stagePlan = (
  plan: Plan,
  inbox: Inbox,
  edits: Record<string, AlbumEdits>,
  findExisting: FindExisting,
  inboxDir: string,
) => Promise.all(plan.imports.map((i) => stageAlbum(i, inbox, edits[i.folders[0]] ?? {}, findExisting, inboxDir)));

/** What stays in the inbox, and why. */
export function leftFolders(plan: Plan, folders: InboxFolder[], albums: StagedAlbum[]): LeftFolder[] {
  const used = new Set(albums.map((a) => a.cover));
  const reasons = new Map(plan.leave.map((l) => [l.folder, l.reason]));
  const taken = new Set(plan.imports.flatMap((i) => i.folders));
  return folders
    .filter((f) => !taken.has(f.id) && !(!f.tracks.length && f.images.some((i) => used.has(i.id))))
    .map((f) => ({
      id: f.tracks.length ? f.id : null,
      path: f.path,
      reason: f.tracks.length ? (reasons.get(f.id) ?? "") : "Only a picture, and no album here uses it",
    }));
}

const label = (album: StagedAlbum) => album.covers.find((c) => c.key === album.cover)?.label ?? album.cover;

/** What differs from the last time this album was staged, in words. */
export function describeChanges(old: StagedAlbum | undefined, now: StagedAlbum): string[] {
  if (!old) return ["Newly staged"];
  const changes: string[] = [];
  const field = (name: string, a: string, b: string) => {
    if (a !== b) changes.push(`${name}: ${a || "none"} → ${b || "none"}`);
  };
  field("Artist", old.artist, now.artist);
  field("Album", old.album, now.album);
  field("Year", old.year, now.year);
  field("Genre", old.genre, now.genre);
  field("Cover", label(old), label(now));
  field("Folders", old.sources.join(", "), now.sources.join(", "));
  for (const track of now.tracks) {
    const before = old.tracks.find((t) => t.id === track.id);
    if (before && before.to !== track.to) changes.push(`${before.to} → ${track.to}`);
  }
  return changes;
}
