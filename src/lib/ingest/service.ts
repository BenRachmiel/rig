/** The one import session: what was scanned, the conversation, and what is staged. Server only. */
import path from "node:path";
import { ApiError } from "@/lib/api-error";
import { INGEST_DIR, MUSIC_DIR } from "@/lib/env";
import { findExisting, importAlbum } from "./apply";
import { addCandidates, albumLink, findEditions, guessAlbum, parseName, type AlbumLink, type AlbumQuery } from "./candidates";
import { editionFromFiles } from "./from-files";
import { listInbox, removeFromInbox } from "./inbox-files";
import { addLyrics, type LyricsCache } from "./lyrics";
import { matchTracks } from "./match";
import { chat, modelConfigured, type ChatMessage } from "./model";
import { checkPlan, describeChanges, leftFolders, mergePlan, stagePlan } from "./plan";
import { describeInbox, parseAnswer, SYSTEM_PROMPT, type Answer } from "./prompt";
import { isDiscFolder, surveyInbox, type Survey } from "./survey";
import type { AlbumEdits, Candidate, EditionOption, InboxFolder, IngestView, Plan, StagedAlbum, TranscriptEntry } from "./types";

const INBOX = path.join(/*turbopackIgnore: true*/ MUSIC_DIR, INGEST_DIR);
/** How often a rejected answer goes back to the model, and how often it may search, per message. */
const MAX_ATTEMPTS = 3;
const MAX_SEARCHES = 2;
/** Earlier messages the model gets to see again. */
const REMEMBERED = 6;
const FIND_TIMEOUT_MS = 60_000;
/** Said by the program, because the model at times claims a change it did not make. */
const UNCHANGED = "Nothing staged has changed.";

interface Session {
  phase: IngestView["phase"];
  detail: string;
  error: string | null;
  revision: number;
  survey: Survey | null;
  candidates: Candidate[];
  plan: Plan | null;
  edits: Record<string, AlbumEdits>;
  /** Cover pictures the owner uploaded, by album ID. */
  uploads: Map<string, Buffer>;
  albums: StagedAlbum[];
  lyrics: LyricsCache;
  /** Editions the owner was shown, by the ID to pick them with. */
  offers: Map<string, Omit<Candidate, "id">>;
  /** Imported since the scan. */
  finished: StagedAlbum[];
  transcript: TranscriptEntry[];
  queue: string[];
  abort: AbortController | null;
  /** The owner's corrections, applied one after another. */
  editing: Promise<void>;
  /** Corrections not yet applied. */
  pending: number;
}

const fresh = (): Session => ({
  phase: "idle", detail: "", error: null, revision: 0, survey: null, candidates: [], plan: null,
  edits: {}, uploads: new Map(), albums: [], lyrics: new Map(), offers: new Map(), finished: [], transcript: [], queue: [], abort: null,
  editing: Promise.resolve(), pending: 0,
});

// Kept on globalThis so every route bundle sees the same instance.
const g = globalThis as typeof globalThis & { __ingest?: Session };
const session = (): Session => (g.__ingest ??= fresh());

const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Without a plan from the model, everything stays where it is. */
const currentPlan = (s: Session): Plan =>
  s.plan ?? {
    imports: [],
    leave: s.survey!.folders.filter((f) => f.tracks.length).map((f) => ({ folder: f.id, reason: "Not matched to an album yet" })),
  };

export function view(): IngestView {
  const s = session();
  return {
    configured: modelConfigured(),
    phase: s.phase,
    detail: s.detail,
    error: s.error,
    revision: s.revision,
    scanned: !!s.survey,
    albums: [...s.finished, ...s.albums],
    left: s.survey
      ? [
          ...(s.plan || s.phase === "idle" ? leftFolders(currentPlan(s), s.survey.folders, s.albums) : []),
          ...s.survey.ignored.map((i) => ({ id: null, ...i })),
        ]
      : [],
    transcript: s.transcript,
    queued: s.queue.length,
  };
}

function say(role: TranscriptEntry["role"], content: string): TranscriptEntry {
  const { transcript } = session();
  const entry: TranscriptEntry = { id: (transcript.at(-1)?.id ?? 0) + 1, role, text: content };
  transcript.push(entry);
  return entry;
}

/** Runs one job at a time, then whatever the owner said meanwhile. */
function run(phase: Session["phase"], job: (signal: AbortSignal) => Promise<void>) {
  const s = session();
  if (s.phase !== "idle") throw new ApiError("Busy: wait for the current step to finish", 409);
  const abort = new AbortController();
  Object.assign(s, { phase, detail: "", error: null, abort });
  void s.editing
    .then(() => job(abort.signal))
    .catch((e) => {
      if (abort.signal.aborted) say("note", "Stopped.");
      else {
        console.error("ingest:", e);
        s.error = text(e);
      }
    })
    .finally(() => {
      Object.assign(s, { phase: "idle", detail: "", abort: null });
      const next = s.queue.shift();
      if (next !== undefined) converse(next);
    });
}

const inLibrary = async (artist: string, album: string) => (await findExisting(artist, album)) !== null;

async function restage(plan: Plan, compare: boolean, signal?: AbortSignal) {
  const s = session();
  const inbox = { folders: s.survey!.folders, candidates: s.candidates };
  const albums = await stagePlan(plan, inbox, s.edits, findExisting, INGEST_DIR);
  for (const album of albums) {
    const old = s.albums.find((a) => a.id === album.id);
    album.changes = compare ? describeChanges(old, album) : (old?.changes ?? []);
  }
  // The cover now in use, so that the model sees it and a later plan can keep it
  plan.imports.forEach((entry, i) => (entry.cover = albums[i].cover));
  Object.assign(s, { plan, albums, revision: s.revision + 1 });
  if (!albums.length) return;
  s.detail = "Looking up lyrics";
  await addLyrics(albums, s.survey!.folders.flatMap((f) => f.tracks), s.lyrics, signal);
  s.revision++;
}

/** Corrected names do not outlive a switch to another album, only to another edition. A picked cover does. */
function dropStaleEdits(plan: Plan, previous: Plan | null) {
  const { candidates } = session();
  const group = (release: string) => candidates.find((c) => c.id === release)?.releaseGroup;
  for (const { folders, release } of previous?.imports ?? []) {
    const now = plan.imports.find((i) => i.folders[0] === folders[0]);
    const { edits } = session();
    if (now && group(now.release) !== group(release)) edits[folders[0]] = { cover: edits[folders[0]]?.cover, uploaded: edits[folders[0]]?.uploaded };
  }
}

async function ask(earlier: TranscriptEntry[], history: ChatMessage[], signal: AbortSignal): Promise<{ raw: string; entry: TranscriptEntry }> {
  const s = session();
  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: describeInbox(s.survey!.folders, s.candidates, s.plan, earlier) },
    ...history,
  ];
  const entry = Object.assign(say("model", ""), { thinking: "", output: "", streaming: true });
  try {
    const raw = await chat(
      messages,
      { thinking: (t) => (entry.thinking += t), output: (t) => (entry.output += t) },
      signal,
    );
    return { raw, entry };
  } finally {
    entry.streaming = false;
  }
}

/** One turn with the model: ask, check, and ask again while the answer cannot be used. */
async function think(message: string | null, signal: AbortSignal) {
  const s = session();
  s.phase = "thinking";
  // Told apart from the new message, or the model carries out old requests again
  const earlier = s.transcript.filter((e) => e.text).slice(-REMEMBERED);
  if (message !== null) say("owner", message);
  const history: ChatMessage[] = [{ role: "user", content: message ?? "Plan the import of this inbox." }];
  const link = message && albumLink(message);
  if (link) await search([link], "the link", signal);

  let searches = 0;
  for (let attempt = 1; ; ) {
    s.detail = attempt > 1 ? `Asking again (${attempt} of ${MAX_ATTEMPTS})` : "";
    const { raw, entry } = await ask(earlier, history, signal);
    let answer: Answer | null = null;
    let complaints: string[];
    try {
      answer = parseAnswer(raw);
      entry.text = answer.reply;
      if (answer.search.length && searches < MAX_SEARCHES) {
        searches++;
        const queries = answer.search.map((q) => ({ artist: q.artist || null, album: q.album }));
        const found = await search(queries, queries.map((q) => [q.artist, q.album].filter(Boolean).join(" - ")).join(", "), signal);
        // With nothing new to go on, asking again only invites changes that nobody wanted
        if (found.length || !s.plan) {
          const result = found.length
            ? `The inbox now lists ${found.map((c) => c.id).join(", ")} as well. Continue.`
            : "The search found nothing new. Continue with what there is.";
          history.push({ role: "assistant", content: raw }, { role: "user", content: result });
          continue;
        }
        say("note", 'To search yourself or give a link, use "Find album" on the folder.');
        if (!answer.plan) return;
      }
      complaints = await accept(answer.plan, attempt, signal);
    } catch (e) {
      if (signal.aborted) throw e;
      if (answer) throw e;
      complaints = [text(e)];
    }
    if (!complaints.length) return;
    entry.rejected = true;
    if (attempt === MAX_ATTEMPTS) {
      say("note", `The plan was rejected ${MAX_ATTEMPTS} times, so nothing changed: ${complaints.join("; ")}`);
      return;
    }
    say("note", `Plan rejected, asking again: ${complaints.join("; ")}`);
    history.push(
      { role: "assistant", content: raw },
      { role: "user", content: `The program rejected this:\n- ${complaints.join("\n- ")}\nReply with the corrected JSON object.` },
    );
    attempt++;
  }
}

/** Stages what the model wants changed, or says what is wrong with it. */
async function accept(change: Plan | null, attempt: number, signal: AbortSignal): Promise<string[]> {
  const s = session();
  if (!change) {
    if (!s.plan) return ["A plan is needed"];
    say("note", UNCHANGED);
    return [];
  }
  const inbox = { folders: s.survey!.folders, candidates: s.candidates };
  const plan = mergePlan(s.plan, change);
  const known = s.plan ? checkPlan(s.plan, inbox).doubts : [];
  const { errors, doubts: all } = checkPlan(plan, inbox);
  const doubts = all.filter((d) => !known.includes(d));
  // Doubts are worth asking about once. After that the owner sees them as warnings.
  if (errors.length || (attempt === 1 && doubts.length)) return [...errors, ...doubts];
  const before = s.albums;
  dropStaleEdits(plan, s.plan);
  const compare = s.plan !== null;
  await restage(plan, compare, signal);
  const gone = before.filter((a) => !s.albums.some((b) => b.id === a.id));
  for (const { folders: [id], cover } of change.imports) {
    const picked = s.edits[id]?.cover;
    if (cover && picked && cover !== picked) {
      say("note", `Kept the cover you picked for ${s.albums.find((a) => a.id === id)!.album}. Only you can change it, on the album itself.`);
    }
  }
  if (gone.length) say("note", `No longer staged: ${gone.map((a) => a.album).join(", ")}`);
  if (compare && !gone.length && !s.albums.some((a) => a.changes.length)) say("note", UNCHANGED);
  return [];
}

/** A failed lookup is said and passed over: the other albums can still be planned. */
async function lookUp(wanted: AlbumQuery | AlbumLink, signal: AbortSignal) {
  const s = session();
  const name = "site" in wanted ? "the link" : wanted.album;
  s.detail = `Looking up ${name}`;
  try {
    await addCandidates(s.candidates, wanted, ripSizes(s.survey!.folders), inLibrary, signal);
  } catch (e) {
    if (signal.aborted) throw e;
    say("note", `Could not look up ${name}: ${text(e)}. Scan again to retry.`);
  }
}

/** The discs that lie next to a disc folder, or only the folder. */
const discsWith = (folder: InboxFolder, folders: InboxFolder[]) =>
  isDiscFolder(path.basename(folder.path))
    ? folders.filter((f) => isDiscFolder(path.basename(f.path)) && path.dirname(f.path) === path.dirname(folder.path) && f.tracks.length)
    : [folder];

const trackCount = (folders: InboxFolder[]) => folders.reduce((n, f) => n + f.tracks.length, 0);
const ripSizes = (folders: InboxFolder[]) => folders.filter((f) => f.tracks.length).map((f) => trackCount(discsWith(f, folders)));

async function search(wanted: (AlbumQuery | AlbumLink)[], names: string, signal: AbortSignal): Promise<Candidate[]> {
  const s = session();
  const first = s.candidates.length;
  for (const one of wanted) await lookUp(one, signal);
  const found = s.candidates.slice(first);
  say("note", found.length ? `Looked up ${names}: ${found.length} more candidates` : `Looked up ${names}: nothing new`);
  return found;
}

function requireModel() {
  if (!modelConfigured()) throw new ApiError("No model is set up: LLM_URL and LLM_MODEL are needed", 503);
}

/** Read the inbox from scratch and have the model plan it, or with `manual` leave every folder to the owner. */
export function startScan({ manual = false } = {}) {
  if (!manual) requireModel();
  const s = session();
  run("scanning", async (signal) => {
    s.detail = "Reading the inbox";
    const survey = await surveyInbox(INBOX);
    Object.assign(s, { ...fresh(), phase: s.phase, detail: s.detail, abort: s.abort, revision: s.revision + 1, queue: s.queue, survey });
    if (manual) return;
    for (const folder of survey.folders.filter((f) => f.tracks.length)) {
      await lookUp(guessAlbum(folder), signal);
    }
    if (survey.folders.some((f) => f.tracks.length)) await think(null, signal);
    else await restage({ imports: [], leave: [] }, false);
  });
}

function converse(message: string) {
  run("thinking", (signal) => think(message, signal));
}

/** Something from the owner to the model. It waits its turn if the model is busy. */
export function sendMessage(message: string) {
  requireModel();
  const s = session();
  if (!s.survey && s.phase === "idle") throw new ApiError("Scan the inbox first", 409);
  if (s.phase === "idle") converse(message);
  else s.queue.push(message);
}

/** Stops the scan or the model. An import runs to its end, so no album is left half done. */
export function stop() {
  const s = session();
  if (s.phase === "importing") throw new ApiError("An import cannot be stopped", 409);
  s.queue = [];
  s.abort?.abort();
}

/** One correction by the owner after another, and none while something else is running. */
function byHand(change: () => Promise<void>): Promise<void> {
  const s = session();
  if (s.phase !== "idle") throw new ApiError("Busy: wait for the current step to finish", 409);
  s.pending++;
  const edit = s.editing.then(change).finally(() => s.pending--);
  s.editing = edit.catch(() => {});
  return edit;
}

/** The owner's own corrections. */
export const editAlbum = (id: string, edits: AlbumEdits) => byHand(() => applyEdit(id, edits));

/** The folders that are staged together, or that would be. */
function ripOf(id: string): InboxFolder[] {
  const s = session();
  const folders = s.survey?.folders ?? [];
  const staged = s.plan?.imports.find((i) => i.folders[0] === id);
  if (staged) return folders.filter((f) => staged.folders.includes(f.id));
  const folder = folders.find((f) => f.id === id && f.tracks.length);
  if (!folder) throw new ApiError("No such folder: scan again", 404);
  const taken = new Set(s.plan?.imports.flatMap((i) => i.folders));
  return discsWith(folder, folders.filter((f) => !taken.has(f.id)));
}

const sameTracks = (a: Pick<Candidate, "tracks" | "releaseGroup">, b: typeof a) =>
  a.releaseGroup === b.releaseGroup && JSON.stringify(a.tracks) === JSON.stringify(b.tracks);

/**
 * Editions for a rip, the best fitting first. `query` is a link or "Artist - Album"; without one it is
 * the album already staged, or what the folder seems to hold.
 */
export async function findAlbum(id: string, query: string | null): Promise<EditionOption[]> {
  const s = session();
  if (s.phase !== "idle") throw new ApiError("Busy: wait for the current step to finish", 409);
  const folders = ripOf(id);
  const release = s.plan?.imports.find((i) => i.folders[0] === id)?.release;
  const staged = s.candidates.find((c) => c.id === release);
  const link = query && albumLink(query);
  if (query && !link && /^https?:/i.test(query)) {
    throw new ApiError("Not a link to an album on MusicBrainz or Discogs", 400);
  }
  const wanted = link || (query
    ? parseName(query)
    : staged?.releaseGroup ? { site: "musicbrainz" as const, type: "release-group", id: staged.releaseGroup } : guessAlbum(folders[0]));
  const total = trackCount(folders);
  const found = await findEditions(wanted, [total], inLibrary, AbortSignal.timeout(FIND_TIMEOUT_MS)).catch((e) => {
    throw new ApiError(`Could not search MusicBrainz: ${text(e)}`, 502);
  });
  return found
    .map((edition) => {
      const { matched, unplaced } = matchTracks(folders, edition);
      const offer = `E${s.offers.size + 1}`;
      s.offers.set(offer, edition);
      return {
        id: offer, artist: edition.artist, album: edition.album, year: edition.year, edition: edition.edition,
        matched, total, missing: edition.tracks.length - (total - unplaced.length), unplaced,
        inLibrary: edition.inLibrary, current: !!staged && sameTracks(staged, edition),
      };
    })
    .sort((a, b) => b.matched - a.matched || a.missing - b.missing);
}

/** Stages a rip as an edition that `findAlbum` offered. The program matches the tracks, not the model. */
export const pickAlbum = (id: string, offer: string) => byHand(() => applyPick(id, offer));

async function applyPick(id: string, offer: string) {
  const s = session();
  const edition = s.offers.get(offer);
  if (!edition) throw new ApiError("No such edition: search again", 404);
  if (edition.inLibrary) throw new ApiError(`${edition.artist} - ${edition.album} is already in the library`, 400);
  const folders = ripOf(id);
  const { tracks, unplaced } = matchTracks(folders, edition);
  if (unplaced.length) throw new ApiError(`This edition has no place for ${unplaced.join(", ")}`, 400);
  const known = s.candidates.find((c) => sameTracks(c, edition));
  const release = known ?? { id: `R${s.candidates.length + 1}`, ...edition };
  await stageByHand(folders, release, known ? s.candidates : [...s.candidates, release], tracks);
}

/** Stages a rip with the names its own files give, for the owner to correct. */
export const useFiles = (id: string) => byHand(async () => {
  const folders = ripOf(id);
  const { release, tracks } = editionFromFiles(folders);
  const candidate = { id: `R${session().candidates.length + 1}`, ...release };
  await stageByHand(folders, candidate, [...session().candidates, candidate], tracks);
});

async function stageByHand(folders: InboxFolder[], release: Candidate, candidates: Candidate[], tracks: Record<string, string>) {
  const s = session();
  const change: Plan = { imports: [{ folders: folders.map((f) => f.id), release: release.id, tracks, cover: null }], leave: [] };
  const plan = mergePlan(currentPlan(s), change);
  const { errors } = checkPlan(plan, { folders: s.survey!.folders, candidates });
  if (errors.length) throw new ApiError(errors.join("; "), 400);
  s.candidates = candidates;
  dropStaleEdits(plan, s.plan);
  await restage(plan, true);
  // Said in the conversation, so that the model knows and leaves it alone
  say("note", `Picked by hand for ${folders.map((f) => f.path).join(" + ")}: ${release.artist || "unknown artist"} - ${release.album}, ${release.edition}`);
}

async function applyEdit(id: string, edits: AlbumEdits) {
  const s = session();
  const album = s.albums.find((a) => a.id === id);
  if (!album) throw new ApiError("No such album", 404);
  if (edits.cover !== undefined && !album.covers.some((c) => c.key === edits.cover)) throw new ApiError("No such cover", 400);
  const { swap, ...fields } = edits;
  if (swap) swapTracks(id, swap);
  const old = s.edits[id] ?? {};
  s.edits[id] = { ...old, ...fields, titles: { ...old.titles, ...fields.titles } };
  await restage(s.plan!, false);
  // Said in the conversation, so that the model knows and leaves it alone
  const changes = describeChanges(album, s.albums.find((a) => a.id === id)!);
  if (changes.length) say("note", `Changed by hand, ${album.album}: ${changes.join("; ")}`);
}

/**
 * Two tracks trade positions. With MusicBrainz's list the files trade titles; a list made from the files
 * takes each title along.
 */
function swapTracks(id: string, [a, b]: [string, string]) {
  const s = session();
  const entry = s.plan!.imports.find((i) => i.folders[0] === id)!;
  const [from, to] = [entry.tracks[a], entry.tracks[b]];
  if (!from || !to) throw new ApiError("No such track", 404);
  s.plan = {
    ...s.plan!,
    imports: s.plan!.imports.map((i) => (i === entry ? { ...i, tracks: { ...i.tracks, [a]: to, [b]: from } } : i)),
  };
  s.candidates = s.candidates.map((c) => {
    if (c.id !== entry.release || c.releaseGroup) return c;
    const at = (position: string) => c.tracks.find((t) => t.position === position)!;
    const moved = (position: string) => (position === from ? to : position === to ? from : position);
    return { ...c, tracks: c.tracks.map((t) => ({ ...at(moved(t.position)), position: t.position })) };
  });
}

/** A cover from the owner's computer. It is only written when the album is imported. */
export const uploadCover = (id: string, image: Buffer) => byHand(async () => {
  const s = session();
  if (!s.albums.some((a) => a.id === id)) throw new ApiError("No such album", 404);
  s.uploads.set(id, image);
  s.edits[id] = { ...s.edits[id], cover: "upload", uploaded: (s.edits[id]?.uploaded ?? 0) + 1 };
  await restage(s.plan!, false);
  say("note", `Cover uploaded by hand for ${s.albums.find((a) => a.id === id)!.album}`);
});

export const uploadedCover = (id: string) => session().uploads.get(id) ?? null;

export const inboxEntries = (dir: string) => listInbox(INBOX, dir);

export const deleteFromInbox = (target: string) => byHand(async () => {
  const removed = await removeFromInbox(INBOX, target);
  say("note", `Deleted from the inbox: ${removed}`);
  await forget(removed);
});

/** Takes what was deleted out of the survey. An album that lost tracks is unstaged, to be chosen again. */
async function forget(removed: string) {
  const s = session();
  s.revision++;
  if (!s.survey) return;
  const gone = (...parts: string[]) => {
    const at = path.join(...parts);
    return at === removed || at.startsWith(removed + path.sep);
  };
  const changed = new Set<string>();
  s.survey.ignored = s.survey.ignored.filter((i) => !gone(i.path));
  s.survey.folders = s.survey.folders.flatMap((f) => {
    const tracks = f.tracks.filter((t) => !gone(f.path, t.file));
    if (tracks.length < f.tracks.length) changed.add(f.id);
    if (gone(f.path)) return [];
    return [{ ...f, tracks, images: f.images.filter((i) => !gone(f.path, i.file)), other: f.other.filter((name) => !gone(f.path, name)) }];
  });
  if (!s.plan) return;

  const unstaged = s.plan.imports.filter((i) => i.folders.some((id) => changed.has(id)));
  for (const { folders: [id] } of unstaged) {
    delete s.edits[id];
    s.uploads.delete(id);
  }
  const there = new Set(s.survey.folders.map((f) => f.id));
  const plan: Plan = {
    imports: s.plan.imports.filter((i) => !unstaged.includes(i)),
    leave: [
      ...s.plan.leave.filter((l) => there.has(l.folder)),
      ...unstaged.flatMap((i) => i.folders).filter((id) => there.has(id))
        .map((folder) => ({ folder, reason: "Files were deleted: choose the album again" })),
    ],
  };
  await restage(plan, false);
}

/** Import the albums the owner approved. `rescan` runs once something has arrived. */
export function startImport(revision: number, ids: string[], rescan: () => void) {
  const s = session();
  // What is staged is about to change, and the originals go once it is imported
  if (s.pending) throw new ApiError("A correction is still being saved: try again", 409);
  if (revision !== s.revision) throw new ApiError("The staged albums have changed: look again", 409);
  const approved = ids.map((id) => s.albums.find((a) => a.id === id));
  if (!approved.length || approved.some((a) => !a || a.problems.length)) {
    throw new ApiError("Not everything here can be imported", 400);
  }
  run("importing", async () => {
    let imported = 0;
    for (const album of approved as StagedAlbum[]) {
      album.status = "importing";
      album.error = null;
      try {
        const { leftovers } = await importAlbum(album, s.survey!.folders, INBOX, (done, total) => {
          s.detail = `${album.album}: track ${done + 1} of ${total}`;
        }, s.uploads.get(album.id));
        album.status = "imported";
        if (leftovers.length) album.warnings.push(`Imported, but still in the inbox: ${leftovers.join(", ")}`);
        imported++;
        finish(album);
        say("note", `Imported ${album.artist} - ${album.album}`);
      } catch (e) {
        console.error(`importing ${album.dest}:`, e);
        album.status = "failed";
        album.error = text(e);
      }
    }
    s.revision++;
    if (imported) rescan();
  });
}

/** Takes an imported album out of the inbox the model sees, along with a cover it used up. */
function finish(album: StagedAlbum) {
  const s = session();
  const gone = (path: string, images: string[], hasTracks: boolean) =>
    album.sources.includes(path) || (!hasTracks && images.includes(album.cover));
  s.survey!.folders = s.survey!.folders.filter((f) => !gone(f.path, f.images.map((i) => i.id), f.tracks.length > 0));
  s.plan!.imports = s.plan!.imports.filter((i) => i.folders[0] !== album.id);
  s.albums = s.albums.filter((a) => a !== album);
  s.uploads.delete(album.id);
  s.finished.push(album);
}

/** Where a loose picture from the scan is on disk. */
export function imagePath(id: string): string | null {
  for (const folder of session().survey?.folders ?? []) {
    const image = folder.images.find((i) => i.id === id);
    if (image) return path.join(/*turbopackIgnore: true*/ INBOX, folder.path, image.file);
  }
  return null;
}
