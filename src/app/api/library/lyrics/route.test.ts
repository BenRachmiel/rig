import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseFile } from "music-metadata";
import { nextRequest } from "@/test-helpers";
import { editTag, setLyrics } from "@/lib/id3";
import { AUDIO } from "@/lib/id3-fixtures";
import { INSTRUMENTAL, parseLrc } from "@/lib/lyrics";

const dir = await vi.hoisted(async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  return fs.mkdtempSync(`${os.tmpdir()}/rig-lyrics-`);
});
vi.mock("@/lib/env", () => ({ MUSIC_DIR: dir, PREAMP_ADMIN_URL: "http://preamp:4534" }));
vi.mock("next/headers", () => ({ headers: vi.fn().mockResolvedValue({ get: () => null }) }));

import { GET, PUT } from "./route";

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const LRC = "[00:00.10] Two gone\n[00:00.20] It’s all right";
const tagged = (tags = { title: "Refugee", artist: "TP" }) => editTag(Buffer.alloc(0), { ...tags, album: "Torpedoes" });
const track = (tag: Buffer) => writeFile(join(dir, "a.mp3"), Buffer.concat([tag, AUDIO]));
const get = (file: string) => GET(nextRequest(`http://localhost:3000/api/library/lyrics?file=${encodeURIComponent(file)}`));
const put = (body: object) =>
  PUT(nextRequest("http://localhost:3000/api/library/lyrics", { method: "PUT", body: JSON.stringify(body) }));

let entry: object | null;
let fetched: string[];
beforeEach(() => {
  fetched = [];
  entry = { trackName: "Refugee", artistName: "TP", duration: 0, instrumental: false, plainLyrics: "x", syncedLyrics: LRC };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    fetched.push(url);
    if (url.includes("/search?")) return Response.json([]);
    return entry ? Response.json(entry) : new Response("", { status: 503 });
  }));
});

describe("GET /api/library/lyrics", () => {
  it("returns what it finds, without touching the file", async () => {
    await track(tagged());
    const before = await readFile(join(dir, "a.mp3"));
    expect(await (await get("a.mp3")).json()).toEqual({ title: "Refugee", lyrics: { state: "synced", text: LRC } });
    expect(await readFile(join(dir, "a.mp3"))).toEqual(before);
  });

  it("does not ask when the file has timed lyrics or has no words", async () => {
    for (const [text, state] of [[LRC, "synced"], [INSTRUMENTAL, "instrumental"]]) {
      await track(setLyrics(tagged(), text, parseLrc(text)));
      expect((await (await get("a.mp3")).json()).lyrics).toEqual({ state, text: "" });
    }
    expect(fetched).toEqual([]);
  });

  it("keeps the file's own words when only plain ones turn up", async () => {
    await track(setLyrics(tagged(), "Mine", []));
    entry = { ...entry, syncedLyrics: null };
    expect((await (await get("a.mp3")).json()).lyrics).toEqual({ state: "plain", text: "" });
  });

  it("tells an outage, a file without names and a bad path apart", async () => {
    await track(tagged());
    entry = null;
    expect((await get("a.mp3")).status).toBe(502);
    await track(tagged({ title: "", artist: "TP" }));
    expect((await get("a.mp3")).status).toBe(422);
    expect((await get("../a.mp3")).status).toBe(400);
  });
});

describe("GET /api/library/lyrics with a link", () => {
  const at = (link: string) =>
    GET(nextRequest(`http://localhost:3000/api/library/lyrics?file=a.mp3&link=${encodeURIComponent(link)}`));

  it("returns that track's lyrics, even for a file with timed ones or without names", async () => {
    await track(setLyrics(tagged({ title: "", artist: "" }), LRC, parseLrc(LRC)));
    entry = { ...entry, trackName: "Another", duration: 90 };
    const res = await at("https://lrclib.net/tracks/7");
    expect(await res.json()).toEqual({
      lyrics: { state: "synced", text: LRC, title: "Another", artist: "TP", sec: 90 },
      fileSec: expect.any(Number),
    });
  });

  it("asks nobody about another site's link, and passes on an outage", async () => {
    await track(tagged());
    expect((await at("https://example.com/tracks/7")).status).toBe(400);
    expect(fetched).toEqual([]);
    entry = null;
    expect((await at("https://lrclib.net/tracks/7")).status).toBe(502);
  });
});

describe("PUT /api/library/lyrics", () => {
  it("writes synced lyrics, keeps the rest, and asks for a rescan", async () => {
    await track(tagged());
    expect((await put({ file: "a.mp3", text: LRC })).status).toBe(200);
    const { common } = await parseFile(join(dir, "a.mp3"));
    expect(common.title).toBe("Refugee");
    expect(common.lyrics!.some((l) => l.syncText[0]?.text === "Two gone" && l.syncText[0].timestamp === 100)).toBe(true);
    expect((await readFile(join(dir, "a.mp3"))).subarray(-AUDIO.length)).toEqual(AUDIO);
    await vi.waitFor(() => expect(fetched).toEqual(["http://preamp:4534/admin/scan"]));
  });

  it("refuses empty text, paths outside the library and other formats", async () => {
    await writeFile(join(dir, "a.flac"), AUDIO);
    expect((await put({ file: "a.mp3", text: " " })).status).toBe(400);
    expect((await put({ file: "../a.mp3", text: LRC })).status).toBe(400);
    expect((await put({ file: "a.flac", text: LRC })).status).toBe(415);
    expect(await readFile(join(dir, "a.flac"))).toEqual(AUDIO);
    expect((await readdir(dir)).filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });
});
