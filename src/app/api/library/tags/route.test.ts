import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { rmSync } from "node:fs";
import { readFile, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { nextRequest } from "@/test-helpers";
import { frame, tag, textFrame, frameIds, AUDIO } from "@/lib/id3-fixtures";

const dir = await vi.hoisted(async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  return fs.mkdtempSync(`${os.tmpdir()}/rig-tags-`);
});

vi.mock("@/lib/env", () => ({ MUSIC_DIR: dir, PREAMP_ADMIN_URL: "http://preamp:4534" }));
vi.mock("next/headers", () => ({ headers: vi.fn().mockResolvedValue({ get: () => null }) }));

const mockParseFile = vi.fn();
vi.mock("music-metadata", () => ({ parseFile: (...a: unknown[]) => mockParseFile(...a) }));

vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response()));

import { GET, PATCH } from "./route";

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const getReq = (file: string) =>
  nextRequest(`http://localhost:3000/api/library/tags?file=${encodeURIComponent(file)}`);

const patch = (file: string, tags?: object) =>
  PATCH(
    nextRequest("http://localhost:3000/api/library/tags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file, tags }),
    }),
  );

describe("GET /api/library/tags", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns tag data for a valid file", async () => {
    mockParseFile.mockResolvedValue({
      common: {
        title: "Song",
        artist: "Artist",
        album: "Album",
        albumartist: "Album Artist",
        genre: ["Rock"],
        year: 2020,
        track: { no: 3, of: 12 },
        disk: { no: 1 },
        picture: [{ data: Buffer.from("img") }],
      },
      format: { duration: 245.7, bitrate: 320000 },
    });

    const res = await GET(getReq("Artist/Album/track.mp3"));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      title: "Song",
      artist: "Artist",
      album: "Album",
      albumArtist: "Album Artist",
      genre: "Rock",
      year: 2020,
      track: 3,
      trackTotal: 12,
      disc: 1,
      duration: 246,
      bitrate: 320,
      hasCover: true,
    });
  });

  it("returns nulls for missing metadata", async () => {
    mockParseFile.mockResolvedValue({ common: {}, format: {} });
    const body = await (await GET(getReq("track.mp3"))).json();
    expect(body).toMatchObject({ title: null, artist: null, hasCover: false, duration: null });
  });

  it("returns 400 when file param is missing", async () => {
    const res = await GET(nextRequest("http://localhost:3000/api/library/tags"));
    expect(res.status).toBe(400);
  });

  it("rejects path traversal", async () => {
    expect((await GET(getReq("../../etc/passwd"))).status).toBe(400);
  });

  it("returns 500 on parse failure", async () => {
    mockParseFile.mockRejectedValue(new Error("corrupt file"));
    const res = await GET(getReq("bad.mp3"));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("corrupt file");
  });
});

describe("PATCH /api/library/tags", () => {
  const path = join(dir, "track.mp3");
  const original = tag(3, [
    textFrame("TIT2", "Old"),
    textFrame("TCON", "Rock"),
    textFrame("TRCK", "3/12"),
    textFrame("TYER", "1997"),
    frame("APIC", Buffer.alloc(8000, 1)),
    frame("TXXX", Buffer.from("\0replaygain_track_gain\0-6 dB")),
    frame("COMM", Buffer.from("\0eng\0note")),
    frame("PRIV", Buffer.from("owner\0data")),
  ]);

  beforeEach(async () => {
    vi.clearAllMocks();
    mockParseFile.mockResolvedValue({ common: {}, format: {} });
    await writeFile(path, Buffer.concat([original, AUDIO]));
  });

  it("changes only the edited frames, keeps the audio, and puts artwork last", async () => {
    expect((await patch("track.mp3", { title: "Björk", track: 4 })).status).toBe(200);

    const out = await readFile(path);
    expect(frameIds(out)).toEqual(["TIT2", "TCON", "TRCK", "TYER", "TXXX", "COMM", "PRIV", "APIC"]);
    expect(out.includes(Buffer.from("Björk", "utf16le"))).toBe(true);
    expect(out.includes(Buffer.from("4/12", "utf16le"))).toBe(true);
    expect(out.includes(frame("PRIV", Buffer.from("owner\0data")))).toBe(true);
    expect(out.subarray(-AUDIO.length)).toEqual(AUDIO);
    expect(await readdir(dir)).toEqual(["track.mp3"]);
  });

  it("removes a frame when its field is cleared", async () => {
    expect((await patch("track.mp3", { year: null, genre: "" })).status).toBe(200);

    const out = await readFile(path);
    expect(frameIds(out)).not.toContain("TYER");
    expect(frameIds(out)).not.toContain("TCON");
    expect(out.includes(Buffer.from("null", "utf16le"))).toBe(false);
  });

  it("carries over parsed metadata for a file with no ID3v2 tag", async () => {
    await writeFile(path, AUDIO);
    mockParseFile.mockResolvedValue({ common: { artist: "Kept" }, format: {} });

    expect((await patch("track.mp3", { title: "New" })).status).toBe(200);

    const out = await readFile(path);
    expect(frameIds(out)).toEqual(["TIT2", "TPE1"]);
    expect(out.includes(Buffer.from("Kept", "utf16le"))).toBe(true);
  });

  it.each(["track.m4a", "track.flac", "track.ogg"])("refuses to touch %s", async (name) => {
    const bytes = Buffer.from("not an mp3");
    await writeFile(join(dir, name), bytes);

    expect((await patch(name, { title: "x" })).status).toBe(415);
    expect(await readFile(join(dir, name))).toEqual(bytes);
    rmSync(join(dir, name));
  });

  it("leaves the file alone when the tag cannot be parsed safely", async () => {
    const broken = Buffer.concat([tag(2, []), AUDIO]);
    await writeFile(path, broken);

    expect((await patch("track.mp3", { title: "x" })).status).toBe(500);
    expect(await readFile(path)).toEqual(broken);
  });

  it.each(["19a", 19.5, -1, 12345, true])("rejects the year %j without touching the file", async (year) => {
    expect((await patch("track.mp3", { year })).status).toBe(400);
    expect(await readFile(path)).toEqual(Buffer.concat([original, AUDIO]));
  });

  it("returns 400 when file or tags is missing", async () => {
    expect((await patch("track.mp3")).status).toBe(400);
  });

  it("rejects path traversal", async () => {
    expect((await patch("../secret.mp3", { title: "x" })).status).toBe(400);
  });
});
