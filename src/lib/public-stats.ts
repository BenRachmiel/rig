/** Public listening stats: a snapshot taken when its owner asks, and all that visitors ever read. Server only. */
import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { ApiError, badRequest } from "@/lib/api-error";
import { photosByName } from "@/lib/artist-photos";
import { transaction } from "@/lib/db";
import { PREAMP_ADMIN_URL } from "@/lib/env";
import { LISTENING_RANGES, type DashboardStats, type ListeningStats } from "@/lib/listening-api";
import { trackPlaces } from "@/lib/track-places";
import type { ArtistSummary } from "@/types/api";
import { MAX_PUBLIC_NAME, type ListedPage, type SharePage, type Snapshot } from "@/types/public-stats";

const TOKEN_BYTES = 16;
const IMAGE_NAME_LENGTH = 16;
/** One size for every place a cover is drawn: about what the largest card shows. */
const COVER_PX = 256;
/** preamp answers with the original when it cannot resize, which would swell the row: left out instead. */
const MAX_COVER_BYTES = 100_000;
const COVERS_AT_ONCE = 8;

/** The owner's clock, so that days and hours fall where their own Listening view puts them. */
export interface Clock {
  tz?: string;
  zone?: string;
}

/** A request's clock, as preamp's own parameters; preamp checks what they say. */
export function clockOf({ tz, zone }: Record<string, unknown>): Clock {
  return { tz: typeof tz === "string" ? tz : undefined, zone: typeof zone === "string" ? zone : undefined };
}

async function ask(path: string, headers: Record<string, string>): Promise<Response> {
  const res = await fetch(`${PREAMP_ADMIN_URL}${path}`, { headers, cache: "no-store" });
  // 404 is an album without art
  if (!res.ok && !(res.status === 404 && path.startsWith("/rest/"))) {
    throw new ApiError(`preamp answered ${res.status}: ${await res.text()}`, 502);
  }
  return res;
}

/** Numbers ids as they come, so that what is published carries none of preamp's and ranges share them. */
function numbered() {
  const ids = new Map<string, string>();
  const of = (id: string) => ids.get(id) ?? ids.set(id, String(ids.size)).get(id)!;
  return { ids, of };
}

// Field by field: whatever preamp adds to its answer stays private. Ids of pictures and songs are
// numbered; an artist's is their place in the list.
function toPublic(
  stats: ListeningStats,
  showWhen: boolean,
  art: (id: string) => string,
  song: (id: string) => string,
): DashboardStats {
  const { totals, topArtists, topAlbums, topSongs, genres, bucket, series, byHour } = stats;
  return {
    totals: {
      plays: totals.plays,
      seconds: totals.seconds,
      artists: totals.artists,
      albums: totals.albums,
      songs: totals.songs,
    },
    topArtists: topArtists.map(({ name, albumId, plays, seconds }, i) => ({
      id: String(i),
      name,
      albumId: art(albumId),
      plays,
      seconds,
    })),
    topAlbums: topAlbums.map(({ id, name, artist, plays }) => ({ id: art(id), name, artist, plays })),
    topSongs: topSongs.map(({ id, title, artist, albumId, plays }) => ({
      id: song(id),
      title,
      artist,
      albumId: art(albumId),
      plays,
    })),
    genres: genres.map(({ name, plays }) => ({ name, plays })),
    ...(showWhen && {
      bucket,
      series: series.map(({ bucket, plays, seconds }) => ({ bucket, plays, seconds })),
      byHour: [...byHour],
    }),
  };
}

async function subsonic(path: string, headers: Record<string, string>) {
  return (await (await ask(`/rest/${path}`, headers)).json())["subsonic-response"];
}

/** Only kinds of picture that cannot run anything: they are served from rig's own origin. */
const PICTURE = /^image\/(jpeg|png|webp|gif)$/;

async function thumbnail(id: string, headers: Record<string, string>): Promise<string | null> {
  const res = await ask(`/rest/getCoverArt?id=${encodeURIComponent(id)}&size=${COVER_PX}`, headers);
  const type = res.headers.get("content-type") ?? "";
  // preamp's Subsonic errors come back as HTTP 200
  if (!res.ok || !PICTURE.test(type)) return null;
  const bytes = Buffer.from(await res.arrayBuffer());
  return bytes.length > MAX_COVER_BYTES ? null : `data:${type};base64,${bytes.toString("base64")}`;
}

/** The caller's own stats: `headers` (from preampHeaders) name them, and no other user is ever asked for. */
export async function takeSnapshot(
  headers: Record<string, string>,
  showWhen: boolean,
  { tz, zone }: Clock = {},
): Promise<Snapshot> {
  const answers = await Promise.all(
    LISTENING_RANGES.map(async ({ value }) => {
      const query = new URLSearchParams({ range: value, ...(tz && { tz }), ...(zone && { zone }) });
      return [value, (await (await ask(`/admin/listening?${query}`, headers)).json()) as ListeningStats] as const;
    }),
  );

  const art = numbered();
  const song = numbered();
  const ranges = Object.fromEntries(
    answers.map(([range, stats]) => [range, toPublic(stats, showWhen, art.of, song.of)]),
  ) as Snapshot["ranges"];

  const byName = photosByName(
    ((await subsonic("getArtists?f=json", headers)).artists.index ?? []).flatMap((i: { artist: ArtistSummary[] }) => i.artist),
  );
  const photos = Object.fromEntries(
    answers.flatMap(([, { topArtists }]) =>
      topArtists.flatMap(({ name }): [string, string][] => {
        const photo = byName.get(name);
        return photo ? [[name, art.of(photo)]] : [];
      }),
    ),
  );

  const albums = new Set(answers.flatMap(([, { topSongs }]) => topSongs.map((s) => s.albumId)));
  // An album gone since it was played has no answer, and its songs no place
  const found = await Promise.all(
    [...albums].map(async (id) => (await subsonic(`getAlbum?id=${encodeURIComponent(id)}&f=json`, headers)).album),
  );
  const places = Object.fromEntries(
    [...trackPlaces(found.filter(Boolean))].flatMap(([id, place]): [string, string][] =>
      song.ids.has(id) ? [[song.ids.get(id)!, place]] : [],
    ),
  );

  const covers: Snapshot["covers"] = {};
  const pictures = [...art.ids];
  for (let i = 0; i < pictures.length; i += COVERS_AT_ONCE) {
    await Promise.all(
      pictures.slice(i, i + COVERS_AT_ONCE).map(async ([id, key]) => {
        const picture = await thumbnail(id, headers);
        if (picture) covers[key] = picture;
      }),
    );
  }
  return { showWhen, covers, photos, places, ranges };
}

const today = () => new Date().toISOString().slice(0, 10);

/** The display name as it will be shown, or an ApiError. */
export function publicName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name) throw badRequest("Choose a name to publish under");
  if ([...name].length > MAX_PUBLIC_NAME) throw badRequest(`The name can be at most ${MAX_PUBLIC_NAME} characters`);
  // Control characters, line breaks, and what reorders the text around it
  if (/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u{202a}-\u{202e}\u{2066}-\u{2069}]/u.test(name)) {
    throw badRequest("The name has characters that cannot be shown");
  }
  return name;
}

const COLUMNS = "token, name, as_of AS asOf, json_extract(snapshot, '$.showWhen') AS showWhen";

const toPage = <T extends SharePage>(row: object) => ({ ...row, showWhen: !!(row as { showWhen: number }).showWhen }) as T;

export function pageOf(database: DatabaseSync, subject: string): SharePage | null {
  const row = database.prepare(`SELECT ${COLUMNS} FROM public_stats WHERE subject = ?`).get(subject);
  return row ? toPage(row) : null;
}

/**
 * Removes a page made for an earlier account under this subject: one deleted in preamp's own UI and
 * made again has a new id, and removing that through rig would miss the old page.
 */
export function dropStale(database: DatabaseSync, subject: string, userId: string): void {
  database.prepare("DELETE FROM public_stats WHERE subject = ? AND user_id <> ?").run(subject, userId);
}

/**
 * The row's JSON and its pictures, which go in rows of their own so that neither a page nor a picture
 * is read with all the rest. Each is named by its content, so what an address shows never changes.
 */
function apart(snapshot: Snapshot) {
  const images = new Map<string, { type: string; bytes: Buffer }>();
  const covers = Object.fromEntries(
    Object.entries(snapshot.covers).map(([key, url]) => {
      const [, type, data] = /^data:(.+);base64,(.*)$/.exec(url)!;
      const bytes = Buffer.from(data, "base64");
      const name = createHash("sha256").update(bytes).digest("hex").slice(0, IMAGE_NAME_LENGTH);
      images.set(name, { type, bytes });
      return [key, name];
    }),
  );
  return { json: JSON.stringify({ ...snapshot, covers }), images };
}

function storeImages(database: DatabaseSync, token: string, images: ReturnType<typeof apart>["images"]) {
  database.prepare("DELETE FROM public_image WHERE token = ?").run(token);
  const insert = database.prepare("INSERT INTO public_image (token, name, type, bytes) VALUES (?, ?, ?, ?)");
  for (const [name, { type, bytes }] of images) insert.run(token, name, type, bytes);
}

/** Makes the user's page, or overwrites it under the same link. */
export function publish(
  database: DatabaseSync,
  user: { subject: string; id: string },
  name: string,
  snapshot: Snapshot,
): SharePage {
  const { json, images } = apart(snapshot);
  return transaction(database, () => {
    database
      .prepare(
        `INSERT INTO public_stats (subject, user_id, token, name, as_of, snapshot) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (subject) DO UPDATE SET user_id = excluded.user_id, name = excluded.name,
           as_of = excluded.as_of, snapshot = excluded.snapshot`,
      )
      .run(user.subject, user.id, randomBytes(TOKEN_BYTES).toString("base64url"), name, today(), json);
    const page = pageOf(database, user.subject)!;
    storeImages(database, page.token, images);
    return page;
  });
}

/**
 * Never creates: a page turned off while its stats were being read stays off. Nor does it touch one
 * published since under another link or with another choice about when its owner listens.
 */
export function refresh(database: DatabaseSync, subject: string, token: string, snapshot: Snapshot): SharePage | null {
  const { json, images } = apart(snapshot);
  return transaction(database, () => {
    const { changes } = database
      .prepare(
        `UPDATE public_stats SET as_of = ?, snapshot = ?
         WHERE subject = ? AND token = ? AND json_extract(snapshot, '$.showWhen') = ?`,
      )
      .run(today(), json, subject, token, Number(snapshot.showWhen));
    if (!changes) return null;
    storeImages(database, token, images);
    return pageOf(database, subject);
  });
}

export function turnOff(database: DatabaseSync, subject: string): void {
  database.prepare("DELETE FROM public_stats WHERE subject = ?").run(subject);
}

export function listPages(database: DatabaseSync): ListedPage[] {
  const rows = database.prepare(`SELECT ${COLUMNS}, user_id AS userId FROM public_stats ORDER BY name`).all();
  return rows.map((row) => toPage<ListedPage>(row));
}

export function removeByToken(database: DatabaseSync, token: string): void {
  database.prepare("DELETE FROM public_stats WHERE token = ?").run(token);
}

export function removeByUser(database: DatabaseSync, userId: string): void {
  database.prepare("DELETE FROM public_stats WHERE user_id = ?").run(userId);
}

/** What a visitor with the link may see. */
export function readPublic(database: DatabaseSync, token: string): { name: string; asOf: string; snapshot: Snapshot } | null {
  const row = database.prepare("SELECT name, as_of AS asOf, snapshot FROM public_stats WHERE token = ?").get(token) as
    | { name: string; asOf: string; snapshot: string }
    | undefined;
  return row ? { name: row.name, asOf: row.asOf, snapshot: JSON.parse(row.snapshot) } : null;
}

/** One picture of a public page. Turning the page off or removing it takes its pictures with it. */
export function readImage(database: DatabaseSync, token: string, name: string): { type: string; bytes: Uint8Array } | null {
  const row = database.prepare("SELECT type, bytes FROM public_image WHERE token = ? AND name = ?").get(token, name) as
    | { type: string; bytes: Uint8Array }
    | undefined;
  return row ?? null;
}
