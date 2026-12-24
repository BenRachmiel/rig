import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { editTag } from "@/lib/id3";
import { AUDIO } from "@/lib/id3-fixtures";
import { surveyInbox } from "./survey";

let root: string;
const LATER = 60 * 60 * 1000;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "rig-survey-"));
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

async function put(file: string, data: Buffer | string = AUDIO) {
  await fs.mkdir(path.join(root, path.dirname(file)), { recursive: true });
  await fs.writeFile(path.join(root, file), data);
}
const survey = (now = Date.now() + LATER) => surveyInbox(root, now);

describe("surveyInbox", () => {
  it("reads tags, pictures and discs, in natural order", async () => {
    await put("Album/10.mp3");
    await put("Album/2.MP3", Buffer.concat([editTag(Buffer.alloc(0), { title: "Two", track: "2/9" }), AUDIO]));
    await put("Album/info.txt", "x");
    await put("Art/cover.jpg", "x");
    await put("Set/CD1/1.mp3");
    const { folders, ignored } = await survey();
    expect(ignored).toEqual([]);
    expect(folders.map((f) => [f.id, f.path])).toEqual([["F1", "Album"], ["F2", "Art"], ["F3", "Set/CD1"]]);
    expect(folders[0].tracks.map((t) => [t.id, t.file, t.tags.title, t.tags.track])).toEqual([
      ["T1", "2.MP3", "Two", "2/9"], ["T2", "10.mp3", null, null],
    ]);
    expect(folders[0].other).toEqual(["info.txt"]);
    expect(folders[1].images[0]).toMatchObject({ id: "C1", file: "cover.jpg" });
  });

  it("leaves alone what is not a finished MP3 rip", async () => {
    await put("Artist/Album/01.mp3");
    await put("Flac/01.flac");
    await put("loose.mp3");
    await put(".rig-import-1/01.mp3");
    const { folders, ignored } = await survey();
    expect(folders).toEqual([]);
    expect(Object.fromEntries(ignored.map((i) => [i.path, i.reason.split(/[:,]| other/)[0]]))).toEqual({
      "loose.mp3": "Loose file", "Artist/Album": "Already in Artist/Album form", Flac: "Has audio",
    });
  });

  it("waits for a folder that is still changing", async () => {
    await put("Album/01.mp3");
    expect((await survey(Date.now())).ignored[0].reason).toContain("still be arriving");
  });

  it("reads nothing while another copy runs", async () => {
    await put(".migration-in-progress", "");
    await expect(survey()).rejects.toThrow("another copy is running");
  });

  it("takes a batch at a time", async () => {
    for (let i = 10; i < 22; i++) await put("Album " + i + "/01.mp3");
    const { folders, ignored } = await survey();
    expect(folders).toHaveLength(10);
    expect(ignored.map((i) => i.reason)).toEqual(Array(2).fill("Next batch: scan again after these"));
  });
});
