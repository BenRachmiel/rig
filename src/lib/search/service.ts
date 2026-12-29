/** Keeps the index fresh: in the background, when a search finds it old. */
import { db } from "@/lib/db";
import { INGEST_DIR, MUSIC_DIR } from "@/lib/env";
import { resolveSafe } from "@/lib/safe-path";
import { indexLibrary } from "./index";

/** Downloads arrive without rig hearing of them. */
const FRESH_MS = 5 * 60 * 1000;

interface Indexer {
  /** When the last run finished; 0 when a change is known since. */
  at: number;
  /** A change came while a run was going, which may have passed it by. */
  missed: boolean;
  running: Promise<void> | null;
}

const g = globalThis as typeof globalThis & { __indexer?: Indexer };
const indexer = () => (g.__indexer ??= { at: 0, missed: false, running: null });

export function markIndexStale() {
  const i = indexer();
  i.at = 0;
  i.missed = !!i.running;
}

/** Starts a run if the index is old. True while one is going. */
export function refreshIndex(now = Date.now()): boolean {
  const i = indexer();
  if (i.running) return true;
  if (now - i.at < FRESH_MS) return false;
  i.running = indexLibrary(db(), MUSIC_DIR, resolveSafe(INGEST_DIR) ?? "")
    .then(() => {
      i.at = i.missed ? 0 : Date.now();
    })
    // Nobody waits for this; the next search tries again
    .catch((e) => console.error("cannot index the library:", e))
    .finally(() => {
      i.running = null;
      i.missed = false;
    });
  return true;
}
