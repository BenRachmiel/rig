/** A listen counts once half the track (or 4 minutes, whichever is sooner) has played. */
const MAX_THRESHOLD_S = 240;
/** Shorter tracks never count, matching ListenBrainz and Last.fm. */
const MIN_TRACK_S = 30;
/** A larger jump between two timeupdates is a seek, not playback. */
const MAX_STEP_S = 2;

interface Current {
  id: string;
  startedAt: number;
  threshold: number;
  played: number;
  last: number;
  submitted: boolean;
}

/** Counts real playing time (seeks excluded) and submits each listen once. */
export function createListenTracker(submit: (songId: string, startedAtMs: number) => void) {
  let cur: Current | null = null;

  return {
    start(songId: string, durationS: number, startedAtMs: number) {
      cur = durationS >= MIN_TRACK_S
        ? { id: songId, startedAt: startedAtMs, threshold: Math.min(durationS / 2, MAX_THRESHOLD_S), played: 0, last: 0, submitted: false }
        : null;
    },

    stop() {
      cur = null;
    },

    /** Feed the element's currentTime from each timeupdate while playing. */
    tick(positionS: number) {
      if (!cur) return;
      const step = positionS - cur.last;
      cur.last = positionS;
      if (step <= 0 || step > MAX_STEP_S) return;
      cur.played += step;
      if (!cur.submitted && cur.played >= cur.threshold) {
        cur.submitted = true;
        submit(cur.id, cur.startedAt);
      }
    },
  };
}
