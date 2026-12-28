import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import type { About } from "./lookup";

/** An answer, a miss included, is this long before it is asked for again. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

const running = new Map<string, Promise<About | null>>();

/**
 * `find`, remembered in a file of its own under `dir`. A failure is not remembered, and an old answer
 * stands in for it. Requests for the same key while one runs share it.
 */
export function cached(dir: string, key: string[], find: () => Promise<About | null>, now = Date.now()) {
  const file = path.join(dir, `${createHash("sha256").update(JSON.stringify(key)).digest("hex")}.json`);
  const known = running.get(file);
  if (known) return known;
  const answer = read(file, now, find).finally(() => running.delete(file));
  running.set(file, answer);
  return answer;
}

async function read(file: string, now: number, find: () => Promise<About | null>): Promise<About | null> {
  const text = await fs.readFile(file, "utf8").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return null;
    throw e;
  });
  const hit: { at: number; about: About | null } | null = text === null ? null : JSON.parse(text);
  if (hit && now - hit.at <= KEEP_MS) return hit.about;
  let about: About | null;
  try {
    about = await find();
  } catch (e) {
    if (!hit) throw e;
    console.warn("keeping the old answer:", e);
    return hit.about;
  }
  // Renamed into place, so a crash cannot leave half an answer
  const tmp = `${file}.${randomBytes(4).toString("hex")}.tmp`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(tmp, JSON.stringify({ at: now, about }));
  await fs.rename(tmp, file);
  return about;
}
