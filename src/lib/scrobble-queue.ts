/** Listens wait here until preamp has them, so a dropped connection does not lose them. */
import { reverbApi } from "@/lib/reverb-api";

const KEY = "rig-pending-scrobbles";
/** Oldest listens go first once this many are waiting. */
const MAX_PENDING = 500;

type Listen = [songId: string, startedAtMs: number];

const pending = (): Listen[] => JSON.parse(localStorage.getItem(KEY) ?? "[]");
const save = (listens: Listen[]) => localStorage.setItem(KEY, JSON.stringify(listens.slice(-MAX_PENDING)));

let flushing: Promise<void> | null = null;

async function drain() {
  for (let next = pending()[0]; next; next = pending()[0]) {
    await reverbApi.scrobble(...next);
    // Re-read: more may have been queued during the request
    save(pending().filter(([id, at]) => id !== next[0] || at !== next[1]));
  }
}

/** Sends what is waiting, oldest first, stopping at the first failure. */
export function flushScrobbles(): Promise<void> {
  flushing ??= drain().finally(() => { flushing = null; });
  return flushing;
}

export function queueScrobble(songId: string, startedAtMs: number): Promise<void> {
  save([...pending(), [songId, startedAtMs]]);
  return flushScrobbles();
}
