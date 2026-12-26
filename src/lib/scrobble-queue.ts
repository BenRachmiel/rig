/** Listens wait here until preamp has them, so a dropped connection does not lose them. */
import { RequestError } from "@/lib/read-json";
import { reverbApi } from "@/lib/reverb-api";

const KEY = "rig-pending-scrobbles";
/** Oldest listens go first once this many are waiting. */
const MAX_PENDING = 500;
/** Subsonic's code for something that does not exist, such as a song deleted since. */
const NOT_FOUND = 70;

type Listen = [songId: string, startedAtMs: number];

const pending = (): Listen[] => JSON.parse(localStorage.getItem(KEY) ?? "[]");
const save = (listens: Listen[]) => localStorage.setItem(KEY, JSON.stringify(listens.slice(-MAX_PENDING)));

let flushing: Promise<void> | null = null;

async function drain() {
  for (let next = pending()[0]; next; next = pending()[0]) {
    try {
      await reverbApi.scrobble(...next);
    } catch (e) {
      // This one can never be sent, and would hold up all those behind it
      if (!(e instanceof RequestError && e.code === NOT_FOUND)) throw e;
    }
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
