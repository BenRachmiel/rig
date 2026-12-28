import type { DatabaseSync } from "node:sqlite";
import type { Found } from "./lookup";

/** An answer, a miss included, is this long before it is asked for again. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export interface Answer {
  found: Found | null;
  /** When it was found, and when it is due to be asked for again. */
  at: number;
  due: number;
  /** A refresh that was asked for failed, so this is the old answer. */
  failed?: true;
}

/** `renewal` says there was an answer before, so that nothing kept elsewhere should be trusted for a new one. */
type Find = (renewal: boolean) => Promise<Found | null>;

const running = new Map<string, Promise<Answer>>();

const answer = (found: Found | null, at: number): Answer => ({ found, at, due: at + KEEP_MS });

/**
 * `find`, remembered in the database under `parts`. They are read again to store the answer, for what
 * the lookup itself found out about its subject. An old answer is given at once and renewed behind the
 * caller's back. `refresh` waits for a new one, and settles for the old one if that fails. A failure
 * is never remembered.
 */
export async function cached(database: DatabaseSync, parts: () => string[], find: Find, { refresh = false, now = Date.now() } = {}) {
  const key = JSON.stringify(parts());
  const row = database.prepare("SELECT at, found FROM about WHERE key = ?").get(key) as { at: number; found: string } | undefined;
  const keep = (found: Found | null) =>
    database.prepare("INSERT OR REPLACE INTO about VALUES (?, ?, ?)").run(JSON.stringify(parts()), now, JSON.stringify(found));
  if (!row) return renew(key, find, keep, now, false);

  const hit = answer(JSON.parse(row.found), row.at);
  if (refresh) {
    return renew(key, find, keep, now, true).catch((e): Answer => {
      console.warn("keeping the old answer:", e);
      return { ...hit, failed: true };
    });
  }
  if (now >= hit.due) renew(key, find, keep, now, true).catch((e) => console.warn("keeping the old answer:", e));
  return hit;
}

/** Callers who ask while one lookup runs share it. */
function renew(key: string, find: Find, keep: (found: Found | null) => void, now: number, renewal: boolean): Promise<Answer> {
  let pending = running.get(key);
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
