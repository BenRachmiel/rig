/** Listens wait here until preamp has them, so a dropped connection does not lose them. */
import { me } from "@/lib/me";
import { RequestError } from "@/lib/read-json";
import { reverbApi } from "@/lib/reverb-api";

const KEY = "rig-pending-scrobbles";
/** Oldest listens go first once this many are waiting. */
const MAX_PENDING = 500;
/** Subsonic's code for something that does not exist, such as a song deleted since. */
const NOT_FOUND = 70;

type Listen = [songId: string, startedAtMs: number];

const pending = (key: string): Listen[] => JSON.parse(localStorage.getItem(key) ?? "[]");
const save = (key: string, listens: Listen[]) => localStorage.setItem(key, JSON.stringify(listens.slice(-MAX_PENDING)));

/** Each user's listens wait apart: they are sent as whoever is signed in. Unnamed until that is known. */
const queueKey = () => me().then(({ username }) => `${KEY}:${username}`, () => KEY);

let flushing: Promise<void> | null = null;

async function drain() {
  const key = await queueKey();
  // Queued before anyone was known: whoever is here now takes them
  if (key !== KEY && pending(KEY).length) {
    save(key, [...pending(KEY), ...pending(key)]);
    localStorage.removeItem(KEY);
  }
  for (let next = pending(key)[0]; next; next = pending(key)[0]) {
    try {
      await reverbApi.scrobble(...next);
    } catch (e) {
      // This one can never be sent, and would hold up all those behind it
      if (!(e instanceof RequestError && e.code === NOT_FOUND)) throw e;
    }
    // Re-read: more may have been queued during the request
    save(key, pending(key).filter(([id, at]) => id !== next[0] || at !== next[1]));
  }
}

/** Sends what is waiting, oldest first, stopping at the first failure. */
export function flushScrobbles(): Promise<void> {
  flushing ??= drain().finally(() => { flushing = null; });
  return flushing;
}

export async function queueScrobble(songId: string, startedAtMs: number): Promise<void> {
  const key = await queueKey();
  save(key, [...pending(key), [songId, startedAtMs]]);
  return flushScrobbles();
}
