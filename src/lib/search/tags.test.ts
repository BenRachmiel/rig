// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseBuffer } from "music-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { editTag, setCover, setLyrics } from "@/lib/id3";
import { tagWithoutPictures } from "./tags";

const PICTURE = Buffer.alloc(200_000, 7);
let dir: string;
beforeAll(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), "tags-")); });
afterAll(() => fs.rm(dir, { recursive: true, force: true }));

const put = async (data: Buffer) => {
  const file = path.join(dir, "t.mp3");
  await fs.writeFile(file, data);
  return file;
};

describe("tagWithoutPictures", () => {
  it.each([3, 4])("keeps the words and drops the art (v2.%i)", async (major) => {
    let tag = editTag(Buffer.alloc(0), { title: "One", genre: "Shoegaze" });
    if (major === 4) tag[3] = 4;
    tag = setCover(setLyrics(tag, "lantern light", []), PICTURE, "image/jpeg");
    const slim = (await tagWithoutPictures(await put(Buffer.concat([tag, Buffer.alloc(1000)]))))!;
    expect(slim.length).toBeLessThan(1000);
    const { common } = await parseBuffer(slim, { mimeType: "audio/mpeg" });
    expect(common.title).toBe("One");
    expect(common.genre).toEqual(["Shoegaze"]);
    expect(common.lyrics?.[0].text).toBe("lantern light");
    expect(common.picture).toBeUndefined();
  });

  it("leaves a file without such a tag to the full reader", async () => {
    await expect(tagWithoutPictures(await put(Buffer.from("fLaC and so on")))).resolves.toBeNull();
    await expect(tagWithoutPictures(await put(Buffer.from("x")))).resolves.toBeNull();
  });
});
