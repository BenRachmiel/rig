/** Public listening stats: a snapshot taken when its owner asks, and all that visitors ever read. Server only. */
import { randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { ApiError, badRequest } from "@/lib/api-error";
import { PREAMP_ADMIN_URL } from "@/lib/env";
import type { ListeningStats } from "@/lib/listening-api";
import {
  MAX_PUBLIC_NAME,
  PUBLIC_RANGES,
  type ListedPage,
  type PublicRange,
  type SharePage,
  type Snapshot,
} from "@/types/public-stats";

const TOKEN_BYTES = 16;

// Field by field: whatever preamp adds to its answer stays private
const toPublic = ({ totals, topArtists, topAlbums, topSongs, genres }: ListeningStats): PublicRange => ({
  plays: totals.plays,
  seconds: totals.seconds,
  artists: topArtists.map(({ name, plays }) => ({ name, plays })),
  albums: topAlbums.map(({ name, artist, plays }) => ({ name, artist, plays })),
  tracks: topSongs.map(({ title, artist, plays }) => ({ name: title, artist, plays })),
  genres: genres.map(({ name, plays }) => ({ name, plays })),
});

/** The caller's own stats: `headers` (from preampHeaders) name them, and no other user is ever asked for. */
export async function takeSnapshot(headers: Record<string, string>): Promise<Snapshot> {
  const ranges = await Promise.all(
    PUBLIC_RANGES.map(async ({ value }) => {
      const res = await fetch(`${PREAMP_ADMIN_URL}/admin/listening?range=${value}`, { headers, cache: "no-store" });
      if (!res.ok) throw new ApiError(`preamp answered ${res.status}: ${await res.text()}`, 502);
      return [value, toPublic(await res.json())] as const;
    }),
  );
  return Object.fromEntries(ranges) as Snapshot;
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

const COLUMNS = "token, name, as_of AS asOf";

export function pageOf(database: DatabaseSync, subject: string): SharePage | null {
  const row = database.prepare(`SELECT ${COLUMNS} FROM public_stats WHERE subject = ?`).get(subject);
  return row ? ({ ...row } as unknown as SharePage) : null;
}

/** Makes the user's page, or overwrites it under the same link. */
export function publish(
  database: DatabaseSync,
  user: { subject: string; id: string },
  name: string,
  snapshot: Snapshot,
): SharePage {
  database
    .prepare(
      `INSERT INTO public_stats (subject, user_id, token, name, as_of, snapshot) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (subject) DO UPDATE SET user_id = excluded.user_id, name = excluded.name,
         as_of = excluded.as_of, snapshot = excluded.snapshot`,
    )
    .run(user.subject, user.id, randomBytes(TOKEN_BYTES).toString("base64url"), name, today(), JSON.stringify(snapshot));
  return pageOf(database, user.subject)!;
}

/** Never creates: a page turned off while its stats were being read stays off. */
export function refresh(database: DatabaseSync, subject: string, snapshot: Snapshot): SharePage | null {
  database
    .prepare("UPDATE public_stats SET as_of = ?, snapshot = ? WHERE subject = ?")
    .run(today(), JSON.stringify(snapshot), subject);
  return pageOf(database, subject);
}

export function turnOff(database: DatabaseSync, subject: string): void {
  database.prepare("DELETE FROM public_stats WHERE subject = ?").run(subject);
}

export function listPages(database: DatabaseSync): ListedPage[] {
  const rows = database.prepare(`SELECT ${COLUMNS}, user_id AS userId FROM public_stats ORDER BY name`).all();
  return rows.map((row) => ({ ...row }) as unknown as ListedPage);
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
