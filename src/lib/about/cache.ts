import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import type { About } from "./lookup";

/** An answer, a miss included, is this long before it is asked for again. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export interface Answer {
  about: About | null;
  /** When it was found, and when it is due to be asked for again. */
  at: number;
  due: number;
  /** A refresh that was asked for failed, so this is the old answer. */
  failed?: true;
}

/** `renewal` says there was an answer before, so that nothing kept elsewhere should be trusted for a new one. */
type Find = (renewal: boolean) => Promise<About | null>;

const running = new Map<string, Promise<Answer>>();

const answer = (about: About | null, at: number): Answer => ({ about, at, due: at + KEEP_MS });

/**
 * `find`, remembered in a file of its own under `dir`. An old answer is given at once and renewed
 * behind the caller's back. `refresh` waits for a new one, and settles for the old one if that fails.
 * A failure is never remembered.
 */
export async function cached(dir: string, key: string[], find: Find, { refresh = false, now = Date.now() } = {}) {
  const file = path.join(dir, `${createHash("sha256").update(JSON.stringify(key)).digest("hex")}.json`);
  const hit = await read(file);
  if (!hit) return renew(file, find, now, false);
  if (refresh) {
    return renew(file, find, now, true).catch((e): Answer => {
      console.warn("keeping the old answer:", e);
      return { ...hit, failed: true };
    });
  }
  if (now >= hit.due) renew(file, find, now, true).catch((e) => console.warn("keeping the old answer:", e));
  return hit;
}

async function read(file: string): Promise<Answer | null> {
  const text = await fs.readFile(file, "utf8").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return null;
    throw e;
  });
  if (text === null) return null;
  const { about, at }: { about: About | null; at: number } = JSON.parse(text);
  return answer(about, at);
}

/** Callers who ask while one lookup runs share it. */
function renew(file: string, find: Find, now: number, renewal: boolean): Promise<Answer> {
  let pending = running.get(file);
  if (!pending) {
    pending = write(file, find, now, renewal).finally(() => running.delete(file));
    running.set(file, pending);
  }
  return pending;
}

async function write(file: string, find: Find, now: number, renewal: boolean): Promise<Answer> {
  const about = await find(renewal);
  // Renamed into place, so a crash cannot leave half an answer
  const tmp = `${file}.${randomBytes(4).toString("hex")}.tmp`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(tmp, JSON.stringify({ about, at: now }));
  await fs.rename(tmp, file);
  return answer(about, now);
}
