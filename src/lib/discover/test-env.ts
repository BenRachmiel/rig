// Shared setup for tests that go through the discover service: real temp directories for the
// state file and the music library, and a reset of the service singleton between tests.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "discover-data-"));
export const musicDir = fs.mkdtempSync(path.join(os.tmpdir(), "discover-music-"));
export const stateFile = path.join(dataDir, "discover.json");
export const env = { DATA_DIR: dataDir, MUSIC_DIR: musicDir, LISTENBRAINZ_TOKEN: "tok" };

export function resetService() {
  const g = globalThis as { __discover?: unknown; __jobs?: unknown; __db?: { close(): void } };
  delete g.__discover;
  delete g.__jobs;
  // Not through @/lib/db: it reads the env that is mocked with this module, and the two would wait on each other
  g.__db?.close();
  delete g.__db;
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(dataDir);
  fs.rmSync(musicDir, { recursive: true, force: true });
  fs.mkdirSync(musicDir, { recursive: true });
}

export function addTrack(rel: string) {
  const file = path.join(musicDir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "");
}
