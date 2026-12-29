/** Work that goes on behind the pages: one run of each kind at a time, its last outcome kept over restarts. */
import { db } from "@/lib/db";

/** The headers that say who asked, for calls made on their behalf. */
export type User = Record<string, string>;

export interface Run {
  user: User;
  /** Aborted when an admin stops the run. */
  signal: AbortSignal;
  /** Says how far it is. Throws once the run is stopped, so calling it for each item is enough to end there. */
  progress: (done: number, total: number) => void;
}

/** How the last run ended. */
interface Outcome<T = unknown> {
  /** When it ended, or started if it never did. */
  at: number | null;
  result: T | null;
  error: string | null;
}

export interface JobStatus<T = unknown> extends Outcome<T> {
  running: boolean;
  /** Told to stop, and finishing what it was at. */
  stopping?: boolean;
  done: number;
  /** 0 while that is not known. */
  total: number;
}

interface Job {
  status: JobStatus;
  abort?: AbortController;
  /** Settles when the run under way has ended. */
  ended?: Promise<void>;
  /** Asked for during this run, to follow it. */
  next?: () => void;
}

export const STOPPED = "Stopped";
const INTERRUPTED = "Interrupted by a restart. Run it again to carry on";

// Kept on globalThis so every route bundle sees the same runs
const g = globalThis as typeof globalThis & { __jobs?: Map<string, Job> };

const keyOf = (id: string) => `job:${id}`;
/** The work matters more than the record of it, so this never fails. */
function keep(id: string, outcome: Outcome) {
  try {
    db().prepare("INSERT OR REPLACE INTO meta VALUES (?, ?)").run(keyOf(id), JSON.stringify(outcome));
  } catch (e) {
    console.error(`cannot record how ${id} went:`, e);
  }
}

function kept(id: string): Outcome | null {
  const row = db().prepare("SELECT value FROM meta WHERE key = ?").get(keyOf(id)) as { value: string } | undefined;
  return row ? JSON.parse(row.value) : null;
}

function jobOf(id: string): Job {
  const jobs = (g.__jobs ??= new Map());
  let job = jobs.get(id);
  if (!job) {
    job = { status: { running: false, done: 0, total: 0, at: null, result: null, error: null, ...kept(id) } };
    jobs.set(id, job);
  }
  return job;
}

export const statusOf = <T>(id: string) => jobOf(id).status as JobStatus<T>;

/** Whether this has been run before and nobody stopped it since: then it may run again by itself. */
export const isKeptUp = (id: string) => {
  const { at, error, stopping } = statusOf(id);
  return at !== null && error !== STOPPED && !stopping;
};

/** Waits until it is not running, runs queued behind the present one included. */
export async function idle(id: string) {
  const job = jobOf(id);
  while (job.status.running) await job.ended;
}

export function stop(id: string) {
  const job = jobOf(id);
  delete job.next;
  job.abort?.abort();
  if (job.status.running) job.status.stopping = true;
}

/** Runs `work` in the background. When it is already going that is "busy", and `queue` has it run once more after. */
export function start<T>(id: string, user: User, work: (run: Run) => Promise<T>, { queue = false } = {}): "started" | "busy" {
  const job = jobOf(id);
  if (job.status.running) {
    if (queue) job.next = () => start(id, user, work);
    return "busy";
  }
  const at = Date.now();
  keep(id, { at, result: null, error: INTERRUPTED });
  const abort = (job.abort = new AbortController());
  const status: JobStatus = (job.status = { running: true, done: 0, total: 0, at, result: null, error: null });

  const end = (outcome: Omit<Outcome, "at">) => {
    const ended = { ...outcome, at: Date.now() };
    job.status = { ...status, ...ended, running: false, stopping: false };
    const { next } = job;
    delete job.next;
    keep(id, ended);
    next?.();
  };
  const progress = (done: number, total: number) => {
    abort.signal.throwIfAborted();
    Object.assign(status, { done, total });
  };
  job.ended = Promise.resolve()
    .then(() => work({ user, signal: abort.signal, progress }))
    .then(
      (result) => end({ result, error: null }),
      (e) => {
        if (abort.signal.aborted) return end({ result: null, error: STOPPED });
        console.error(`${id} stopped:`, e);
        end({ result: null, error: e instanceof Error ? e.message : String(e) });
      },
    );
  return "started";
}
