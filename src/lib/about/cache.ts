import type { DatabaseSync } from "node:sqlite";
import type { Found } from "./lookup";
import { REFRESH_MS } from "@/lib/discover/crawl";

/** An answer, a miss included, is this long before it is asked for again. */
const KEEP_MS = REFRESH_MS;

export interface Answer<T = Found> {
  found: T | null;
  /** When it was found, and when it is due to be asked for again. */
  at: number;
  due: number;
  /** A refresh that was asked for failed, so this is the old answer. */
  failed?: true;
}

/** `renewal` says there was an answer before, so that nothing kept elsewhere should be trusted for a new one. */
export interface How {
  /** Ask again, however fresh the answer. */
  refresh?: boolean;
  /** Nobody is waiting: behind those who are, but an old answer will not do. */
  background?: boolean;
  /** Leave every answer there is, however old, and ask again only after a miss. */
  gaps?: boolean;
}

/** What that means to `cached`. */
export const cacheOptions = ({ refresh, background, gaps }: How) => ({ refresh, wait: background, gaps });

type Find<T> = (renewal: boolean) => Promise<T | null>;

const running = new Map<string, Promise<Answer<unknown>>>();

const answer = <T>(found: T | null, at: number): Answer<T> => ({ found, at, due: at + KEEP_MS });

/** What is remembered under these parts, however old. */
export function heldAnswer<T>(database: DatabaseSync, parts: string[]): Answer<T> | null {
  const row = database.prepare("SELECT at, found FROM about WHERE key = ?").get(JSON.stringify(parts)) as { at: number; found: string } | undefined;
  return row ? answer<T>(JSON.parse(row.found), row.at) : null;
}

/**
 * `find`, remembered in the database under `parts`, which are asked for again with the answer: the
 * lookup may itself have found out who its subject is. An old answer is given at once and renewed behind the
 * caller's back, unless they would rather `wait`. `refresh` waits for a new one, and settles for the
 * old one if that fails. With `gaps` any answer serves, however old, and only a miss is asked for again.
 * A failure is never remembered.
 */
export async function cached<T = Found>(database: DatabaseSync, parts: (found?: T | null) => string[], find: Find<T>, { refresh = false, wait = false, gaps = false, now = Date.now() } = {}) {
  const key = JSON.stringify(parts());
  const hit = heldAnswer<T>(database, parts());
  const keep = (found: T | null) =>
    database.prepare("INSERT OR REPLACE INTO about VALUES (?, ?, ?)").run(JSON.stringify(parts(found)), now, JSON.stringify(found));
  if (!hit) return renew(key, find, keep, now, false);

  if (refresh) {
    return renew(key, find, keep, now, true).catch((e): Answer<T> => {
      console.warn("keeping the old answer:", e);
      return { ...hit, failed: true };
    });
  }
  if (gaps) return hit.found === null ? renew(key, find, keep, now, true) : hit;
  if (now < hit.due) return hit;
  const renewed = renew(key, find, keep, now, true);
  if (wait) return renewed;
  renewed.catch((e) => console.warn("keeping the old answer:", e));
  return hit;
}

/** Callers who ask while one lookup runs share it. */
function renew<T>(key: string, find: Find<T>, keep: (found: T | null) => void, now: number, renewal: boolean): Promise<Answer<T>> {
  let pending = running.get(key) as Promise<Answer<T>> | undefined;
  if (!pending) {
    pending = find(renewal)
      .then((found) => {
        keep(found);
        return answer(found, now);
      })
      .finally(() => running.delete(key));
    running.set(key, pending);
  }
  return pending;
}
