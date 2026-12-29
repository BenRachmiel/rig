/** Keeps the index fresh: in the background, when a search finds it old. */
import { db } from "@/lib/db";
import { INGEST_DIR, MUSIC_DIR } from "@/lib/env";
import { start, statusOf, type Run, type User } from "@/lib/runners/registry";
import { resolveSafe } from "@/lib/safe-path";
import { indexLibrary } from "./index";

/** Downloads arrive without rig hearing of them. */
const FRESH_MS = 5 * 60 * 1000;
const JOB = "search";

interface Freshness {
  /** When the last run finished; 0 when a change is known since. */
  at: number;
  /** A change came while a run was going, which may have passed it by. */
  missed: boolean;
}

const g = globalThis as typeof globalThis & { __indexer?: Freshness };
const freshness = () => (g.__indexer ??= { at: 0, missed: false });

export function markIndexStale() {
  freshness().at = 0;
  freshness().missed = true;
}

async function index({ signal, progress }: Run) {
  freshness().missed = false;
  let files = 0;
  await indexLibrary(db(), MUSIC_DIR, resolveSafe(INGEST_DIR) ?? "", () => {
    signal.throwIfAborted();
    progress(++files, 0);
  });
  freshness().at = freshness().missed ? 0 : Date.now();
  return { checked: files };
}

export const startIndex = (user: User = {}) => start(JOB, user, index);

/** Starts a run if the index is old. True while one is going. */
export function refreshIndex(now = Date.now()): boolean {
  if (!statusOf(JOB).running && now - freshness().at < FRESH_MS) return false;
  startIndex();
  return true;
}
