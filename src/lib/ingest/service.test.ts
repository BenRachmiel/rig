import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseFile } from "music-metadata";
import { editTag, setCover, setLyrics } from "@/lib/id3";
import { AUDIO } from "@/lib/id3-fixtures";
import type { Plan } from "./types";

const music = await fs.mkdtemp(path.join(os.tmpdir(), "rig-ingest-"));
vi.stubEnv("MUSIC_DIR", music);
vi.stubEnv("LLM_URL", "http://llm/v1");
vi.stubEnv("LLM_MODEL", "m");
const { startScan, sendMessage, editAlbum, findAlbum, pickAlbum, useFiles, uploadCover, uploadedCover, deleteFromInbox, startImport, stop, view, imagePath } = await import("./service");
afterAll(() => fs.rm(music, { recursive: true, force: true }));

const inbox = path.join(music, "_slskd");
const jpeg = (n: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, n]);
const at = (...p: string[]) => path.join(inbox, ...p);
const exists = (p: string) => fs.access(p).then(() => true, () => false);

const PLAN: Plan = { imports: [{ folders: ["F1"], release: "R1", tracks: { T1: "1-1", T2: "1-2" }, cover: null }], leave: [] };
const answer = (reply: string, plan: Plan | null = null, search: object[] = []) => JSON.stringify({ reply, search, plan });

/** What the model says next, and what it was sent. */
let replies: string[];
let sent: { role: string; content: string }[][];
/** Holds the model's answer back until released. */
let gate: Promise<void>;
/** What LRCLIB has for "Even the Losers"; nothing for the rest. */
let lrclib: () => Response;
const LRC = "[00:00.10] Two gone\n[00:00.20] It’s all right";

beforeEach(async () => {
  delete (globalThis as { __ingest?: unknown }).__ingest;
  await fs.rm(music, { recursive: true, force: true });
  await fs.mkdir(at("Torpedoes"), { recursive: true });
  await fs.mkdir(at("[1979] Torpedoes [CD]"));
  await fs.writeFile(at("[1979] Torpedoes [CD]", "cover.jpg"), jpeg(1));
  const tagged = setCover(editTag(Buffer.alloc(0), { title: "Refugee", artist: "TP", album: "Torpedoes" }), jpeg(2), "image/jpeg");
  await fs.writeFile(at("Torpedoes", "01.mp3"), Buffer.concat([tagged, AUDIO, Buffer.from("one")]));
  await fs.writeFile(at("Torpedoes", "02 Evn the Losers.mp3"), Buffer.concat([AUDIO, Buffer.from("two")]));
  await fs.writeFile(at("Torpedoes", "rip.log"), "log");
  const old = new Date(Date.now() - 60 * 60 * 1000);
  for (const dir of ["Torpedoes", "[1979] Torpedoes [CD]"]) await fs.utimes(at(dir), old, old);

  replies = [];
  sent = [];
  gate = Promise.resolve();
  lrclib = () => Response.json({ trackName: "Even the Losers", artistName: "TP", duration: 0, instrumental: false, plainLyrics: "x", syncedLyrics: LRC });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes("/release-group?")) {
      return Response.json({ "release-groups": [{ id: "rg", title: "Torpedoes", score: 100, "first-release-date": "1979" }] });
    }
    if (url.includes("/release-group/")) {
      return Response.json(url.includes("/rg?") ? { id: "rg", title: "Torpedoes" } : { id: "linked", title: "Linked", "first-release-date": "1980" });
    }
    if (url.includes("/release?")) {
      const tracks = ["Refugee", "Even the Losers"].map((title) => ({ title, length: 0 }));
      return Response.json({ releases: [{ "artist-credit": [{ name: "TP" }], media: [{ tracks }] }] });
    }
    if (url.startsWith("https://lrclib.net")) {
      if (url.includes("/get?") && url.includes("Even+the+Losers")) return lrclib();
      return url.includes("/search?") ? Response.json([]) : new Response("{}", { status: 404 });
    }
    sent.push(JSON.parse(String(init!.body)).messages);
    await gate;
    init!.signal!.throwIfAborted();
    const content = replies.shift() ?? answer("Nothing more to say");
    const chunk = (delta: object, finish_reason: string | null) => "data: " + JSON.stringify({ choices: [{ delta, finish_reason }] }) + "\n\n";
    return new Response(chunk({ reasoning_content: "Hm" }, null) + chunk({ content }, "stop"));
  }));
});

const idle = () => vi.waitFor(() => expect(view().phase).toBe("idle"), { timeout: 8000, interval: 5 });
const notes = () => view().transcript.filter((e) => e.role === "note").map((e) => e.text).join("\n");
async function scan(...said: string[]) {
  replies = said;
  startScan();
  await idle();
}

describe("the import session", () => {
  it("stages a plan, showing the thinking and touching nothing", async () => {
    await scan(answer("One album", PLAN));
    const v = view();
    expect(v.error).toBeNull();
    expect(v.albums).toMatchObject([{ dest: "TP/Torpedoes", cover: "C1", status: "staged", changes: [] }]);
    expect(v.transcript[0]).toMatchObject({ role: "model", text: "One album", thinking: "Hm", streaming: false });
    expect(await fs.readdir(music)).toEqual(["_slskd"]);
    expect(await fs.readdir(at("Torpedoes"))).toHaveLength(3);
    expect(imagePath("C1")).toBe(at("[1979] Torpedoes [CD]", "cover.jpg"));
  });

  it("sends a bad plan back, and gives up after three", async () => {
    const bad = answer("Oops", { ...PLAN, imports: [{ ...PLAN.imports[0], release: "R9" }] });
    await scan(bad, "not json", answer("Better", PLAN));
    expect(view().albums).toHaveLength(1);
    expect(view().transcript.filter((e) => e.role === "model").map((e) => !!e.rejected)).toEqual([true, true, false]);
    expect(sent[1].at(-1)!.content).toContain("no candidate R9");
    await scan(bad, bad, bad);
    expect(view().albums).toEqual([]);
    expect(notes()).toContain("rejected 3 times");
  });

  it("imports what was approved, then clears it out of the inbox", async () => {
    await scan(answer("One album", PLAN));
    const rescan = vi.fn();
    startImport(view().revision, ["F1"], rescan);
    await idle();
    expect(view().albums).toMatchObject([{ status: "imported", error: null }]);
    expect(rescan).toHaveBeenCalledOnce();

    const album = path.join(music, "TP", "Torpedoes");
    expect((await fs.readdir(album)).sort()).toEqual(["01 - Refugee.mp3", "02 - Even the Losers.mp3", "cover.jpg"]);
    const second = path.join(album, "02 - Even the Losers.mp3");
    expect((await parseFile(second)).common).toMatchObject({
      title: "Even the Losers", artist: "TP", albumartist: "TP", album: "Torpedoes", year: 1979,
      track: { no: 2, of: 2 }, disk: { no: 1, of: 1 },
    });
    const bytes = await fs.readFile(second);
    expect(bytes[3]).toBe(3);
    expect(bytes.subarray(-AUDIO.length - 3)).toEqual(Buffer.concat([AUDIO, Buffer.from("two")]));
    expect(Buffer.from((await parseFile(second)).common.picture![0].data)).toEqual(jpeg(1));
    expect(await fs.readdir(inbox)).toEqual([]);
  });

  it("stages lyrics, flags tracks without, and writes them", async () => {
    await scan(answer("One album", PLAN));
    const [album] = view().albums;
    expect(album.tracks.map((t) => t.lyrics)).toEqual([{ state: "missing", text: "" }, { state: "synced", text: LRC }]);
    expect(album.warnings).toContain("No lyrics found for Refugee");
    startImport(view().revision, ["F1"], vi.fn());
    await idle();
    expect(view().albums[0].error).toBeNull();
    const { common } = await parseFile(path.join(music, "TP", "Torpedoes", "02 - Even the Losers.mp3"));
    expect(common.lyrics![0].syncText).toEqual([{ text: "Two gone", timestamp: 100 }, { text: "It’s all right", timestamp: 200 }]);
  });

  it("tells a failed lookup from missing lyrics, and still imports", async () => {
    lrclib = () => new Response("", { status: 503 });
    await scan(answer("One album", PLAN));
    expect(view().albums[0].warnings.join()).toContain("could not be looked up (scan again to retry) for Even the Losers");
    startImport(view().revision, ["F1"], vi.fn());
    await idle();
    expect(view().albums[0].status).toBe("imported");
  });

  it("scans a file with plain lyrics, and gives it timed ones", async () => {
    await fs.writeFile(at("Torpedoes", "02 Evn the Losers.mp3"), Buffer.concat([setLyrics(Buffer.alloc(0), "Mine", []), AUDIO]));
    const old = new Date(Date.now() - 60 * 60 * 1000);
    await fs.utimes(at("Torpedoes"), old, old);
    await scan(answer("One album", PLAN));
    expect(view().albums[0].tracks[1].lyrics).toEqual({ state: "synced", text: LRC });
  });

  it("leaves synced lyrics that a file already has", async () => {
    const file = at("Torpedoes", "02 Evn the Losers.mp3");
    const had = setLyrics(Buffer.alloc(0), "[00:00.05] Mine", [{ start: 50, value: "Mine" }]);
    await fs.writeFile(file, Buffer.concat([had, AUDIO]));
    const old = new Date(Date.now() - 60 * 60 * 1000);
    await fs.utimes(at("Torpedoes"), old, old);
    await scan(answer("One album", PLAN));
    expect(view().albums[0].tracks[1].lyrics).toEqual({ state: "synced", text: "" });
    startImport(view().revision, ["F1"], vi.fn());
    await idle();
    const { common } = await parseFile(path.join(music, "TP", "Torpedoes", "02 - Even the Losers.mp3"));
    expect(common.lyrics![0].syncText[0].text).toBe("Mine");
  });

  it("leaves everything in place when a file changed after the scan", async () => {
    await scan(answer("One album", PLAN));
    await fs.appendFile(at("Torpedoes", "02 Evn the Losers.mp3"), "more");
    startImport(view().revision, ["F1"], vi.fn());
    await idle();
    expect(view().albums).toMatchObject([{ status: "failed", error: expect.stringContaining("changed since the scan") }]);
    expect(await exists(path.join(music, "TP", "Torpedoes"))).toBe(false);
    expect((await fs.readdir(inbox)).sort()).toEqual(["Torpedoes", "[1979] Torpedoes [CD]"]);
    expect(await fs.readdir(at("Torpedoes"))).toHaveLength(3);
  });

  it("never writes over an album that appeared meanwhile", async () => {
    await scan(answer("One album", PLAN));
    await fs.mkdir(path.join(music, "tp", "torpedoes"), { recursive: true });
    startImport(view().revision, ["F1"], vi.fn());
    await idle();
    expect(view().albums[0].error).toContain("already in the library");
    expect(await fs.readdir(at("Torpedoes"))).toHaveLength(3);
  });

  it("refuses to import while a correction is being saved", async () => {
    await scan(answer("One album", PLAN));
    const edit = editAlbum("F1", { album: "Corrected" });
    expect(() => startImport(view().revision, ["F1"], vi.fn())).toThrow("still being saved");
    await edit;
    startImport(view().revision, ["F1"], vi.fn());
    await idle();
    expect(await fs.readdir(path.join(music, "TP"))).toEqual(["Corrected"]);
  });

  it("keeps an original that was replaced while it was being imported", async () => {
    await scan(answer("One album", PLAN));
    const first = at("Torpedoes", "01.mp3");
    const copyFile = fs.mkdir.bind(fs);
    // The folder above the album is made after the last copy and before the originals go
    const spy = vi.spyOn(fs, "mkdir").mockImplementation((async (target: string, options?: object) => {
      if (target === path.join(music, "TP")) await fs.appendFile(first, "downloaded again");
      return copyFile(target, options);
    }) as never);
    startImport(view().revision, ["F1"], vi.fn());
    await idle();
    spy.mockRestore();
    expect(view().albums[0].warnings.join()).toContain("still in the inbox: Torpedoes/01.mp3");
    expect(await exists(first)).toBe(true);
    expect(await exists(at("Torpedoes", "02 Evn the Losers.mp3"))).toBe(false);
  });

  it("imports nothing while another copier works in the inbox", async () => {
    await scan(answer("One album", PLAN));
    await fs.writeFile(at(".migration-in-progress"), "");
    startImport(view().revision, ["F1"], vi.fn());
    await idle();
    expect(view().albums[0].error).toContain(".migration-in-progress");
    expect(await exists(path.join(music, "TP"))).toBe(false);
  });

  it("only takes an approval of what is staged now", async () => {
    await scan(answer("One album", PLAN));
    const { revision } = view();
    await editAlbum("F1", { genre: "Rock" });
    expect(() => startImport(revision, ["F1"], vi.fn())).toThrow("have changed");
    expect(() => startImport(view().revision, ["F9"], vi.fn())).toThrow("can be imported");
    await editAlbum("F1", { year: "79" });
    expect(() => startImport(view().revision, ["F1"], vi.fn())).toThrow("can be imported");
  });

  it("keeps what the owner set by hand, and tells the model", async () => {
    await scan(answer("One album", PLAN));
    await editAlbum("F1", { titles: { T1: "Refugee!" }, cover: "embedded" });
    replies = [answer("Same again", { ...PLAN, imports: [{ ...PLAN.imports[0], cover: "C1" }] })];
    sendMessage("Looks good?");
    await idle();
    expect(view().albums).toMatchObject([{ cover: "embedded", changes: [], tracks: [{ to: "01 - Refugee!.mp3" }, {}] }]);
    expect(notes()).toContain("Kept the cover you picked for Torpedoes");
    const [, context, message] = sent.at(-1)!;
    expect(context.content).toContain("Changed by hand, Torpedoes: Cover");
    expect(context.content).toContain('"cover":"embedded"');
    expect(context.content).not.toContain("Looks good?");
    expect(message).toEqual({ role: "user", content: "Looks good?" });
  });

  it("shows what a message changed", async () => {
    await scan(answer("One album", PLAN));
    replies = [answer("Done", { ...PLAN, imports: [{ ...PLAN.imports[0], cover: "embedded" }] })];
    sendMessage("Use the art in the files");
    await idle();
    expect(view().albums[0].changes).toEqual(["Cover: [1979] Torpedoes [CD]/cover.jpg → Already in the files"]);
    replies = [answer("Held", { imports: [], leave: [{ folder: "F1", reason: "Owner" }] })];
    sendMessage("Hold off");
    await idle();
    expect(notes()).toContain("No longer staged: Torpedoes");
    expect(view().left).toContainEqual({ id: "F1", path: "Torpedoes", reason: "Owner" });
  });

  it("answers a question without changing the plan", async () => {
    await scan(answer("One album", PLAN));
    const { revision } = view();
    replies = [answer("Because")];
    sendMessage("Why?");
    await idle();
    expect(view().revision).toBe(revision);
    expect(view().transcript.slice(-2).map((e) => e.text)).toEqual(["Because", "Nothing staged has changed."]);
  });

  it("queues a message while the model is busy", async () => {
    let open = () => {};
    gate = new Promise((r) => (open = r));
    replies = [answer("One album", PLAN), answer("Hello")];
    startScan();
    await vi.waitFor(() => expect(view().phase).toBe("thinking"), { timeout: 8000 });
    sendMessage("Hi");
    expect(view().queued).toBe(1);
    expect(() => startScan()).toThrow("Busy");
    open();
    await vi.waitFor(() => expect(view().transcript.at(-2)!.text).toBe("Hello"));
    expect(view().queued).toBe(0);
  });

  it("stops on request", async () => {
    let open = () => {};
    gate = new Promise((r) => (open = r));
    startScan();
    await vi.waitFor(() => expect(view().phase).toBe("thinking"), { timeout: 8000 });
    stop();
    open();
    await idle();
    expect(view().error).toBeNull();
    expect(notes()).toContain("Stopped");
  });

  it("looks albums up when the model asks", async () => {
    await scan(answer("Let me look", null, [{ artist: "TP", album: "Torpedoes" }]), answer("One album", PLAN));
    expect(notes()).toContain("nothing new");
    expect(view().albums).toHaveLength(1);
  });

  it("does not ask again after an empty search, so that nothing else changes", async () => {
    await scan(answer("One album", PLAN));
    const { revision } = view();
    replies = [answer("Let me look", null, [{ artist: "TP", album: "Torpedoes" }]), answer("Changed my mind", { imports: [], leave: [{ folder: "F1", reason: "x" }] })];
    sent = [];
    sendMessage("Look for the other one");
    await idle();
    expect(sent).toHaveLength(1);
    expect(view().revision).toBe(revision);
    expect(notes()).toContain("Find album");
  });

  it("looks up a link before the model answers", async () => {
    await scan(answer("One album", PLAN));
    sendMessage("It is https://musicbrainz.org/release-group/2cb36662-3560-4b90-a0a5-7924ac039490");
    await idle();
    expect(notes()).toContain("Looked up the link: 1 more candidates");
    expect(sent.at(-1)![1].content).toContain("R2 TP - Linked");
  });
});

describe("picking an edition by hand", () => {
  const LEAVE: Plan = { imports: [], leave: [{ folder: "F1", reason: "No candidate" }] };

  it("stages a folder that the model left", async () => {
    await scan(answer("Nothing fits", LEAVE));
    const [option] = await findAlbum("F1", null);
    expect(option).toMatchObject({ album: "Torpedoes", edition: "Disc, 2 tracks", matched: 2, total: 2, missing: 0, unplaced: [], current: false });
    await pickAlbum("F1", option.id);
    expect(view().albums).toMatchObject([{ dest: "TP/Torpedoes", tracks: [{ to: "01 - Refugee.mp3" }, { to: "02 - Even the Losers.mp3" }] }]);
    expect(view().left).toEqual([]);
    expect(notes()).toContain("Picked by hand for Torpedoes: TP - Torpedoes");
  });

  it("works when the model never made a plan", async () => {
    await scan("no", "no", "no");
    expect(view().left).toContainEqual({ id: "F1", path: "Torpedoes", reason: "Not matched to an album yet" });
    await pickAlbum("F1", (await findAlbum("F1", "TP - Torpedoes"))[0].id);
    expect(view().albums).toHaveLength(1);
  });

  it("scans without asking the model", async () => {
    startScan({ manual: true });
    await idle();
    expect(sent).toEqual([]);
    expect(view().transcript).toEqual([]);
    expect(view().left).toContainEqual({ id: "F1", path: "Torpedoes", reason: "Not matched to an album yet" });
    await pickAlbum("F1", (await findAlbum("F1", null))[0].id);
    expect(view().albums).toHaveLength(1);
  });

  it("imports with the files' own names, corrected by hand, without MusicBrainz", async () => {
    startScan({ manual: true });
    await idle();
    await useFiles("F1");
    expect(view().albums).toMatchObject([{ artist: "TP", album: "Torpedoes", releaseGroup: null, problems: [] }]);
    expect(view().albums[0].covers.map((c) => c.key)).not.toContain("archive");
    await editAlbum("F1", { year: "1979", titles: { T2: "Even the Losers" } });
    startImport(view().revision, ["F1"], vi.fn());
    await idle();
    expect(view().albums[0]).toMatchObject({ status: "imported", error: null });
    expect((await fs.readdir(path.join(music, "TP", "Torpedoes"))).sort()).toEqual(
      ["01 - Refugee.mp3", "02 - Even the Losers.mp3", "cover.jpg"],
    );
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes("musicbrainz"))).toEqual([]);
  });

  it("can give up on MusicBrainz's names for the files'", async () => {
    await scan(answer("One album", PLAN));
    await useFiles("F1");
    expect(view().albums[0].tracks.map((t) => t.after.title)).toEqual(["Refugee", "Evn the Losers"]);
    await expect(useFiles("F9")).rejects.toThrow("No such folder");
  });

  it("moves tracks, taking titles along only for a list made from the files", async () => {
    await scan(answer("One album", PLAN));
    await editAlbum("F1", { swap: ["T1", "T2"] });
    const names = () => view().albums[0].tracks.map((t) => [t.id, t.to]);
    expect(names()).toEqual([["T2", "01 - Refugee.mp3"], ["T1", "02 - Even the Losers.mp3"]]);

    await useFiles("F1");
    await editAlbum("F1", { swap: ["T1", "T2"] });
    const before = names();
    await editAlbum("F1", { swap: [before[0][0], before[1][0]] });
    expect(names().map(([id]) => id)).toEqual([before[1][0], before[0][0]]);
    expect(view().albums[0].tracks.map((t) => [t.id, t.after.title]).sort()).toEqual([["T1", "Refugee"], ["T2", "Evn the Losers"]]);
    await expect(editAlbum("F1", { swap: ["T1", "T9"] })).rejects.toThrow("No such track");
  });

  it("writes an uploaded cover on import, and nothing before", async () => {
    await scan(answer("One album", PLAN));
    await uploadCover("F1", jpeg(9));
    expect(view().albums[0].cover).toBe("upload");
    expect(uploadedCover("F1")).toEqual(jpeg(9));
    expect(await fs.readdir(at("Torpedoes"))).toHaveLength(3);
    startImport(view().revision, ["F1"], vi.fn());
    await idle();
    expect(view().albums[0].error).toBeNull();
    expect(await fs.readFile(path.join(music, "TP", "Torpedoes", "cover.jpg"))).toEqual(jpeg(9));
  });

  it("unstages an album whose track was deleted, and forgets a deleted folder", async () => {
    await scan(answer("One album", PLAN));
    await deleteFromInbox("Torpedoes/rip.log");
    expect(view().albums[0].deletes).not.toContain("Torpedoes/rip.log");
    const { revision } = view();
    await deleteFromInbox("Torpedoes/01.mp3");
    expect(view().albums).toEqual([]);
    expect(view().revision).toBeGreaterThan(revision);
    expect(view().left).toContainEqual({ id: "F1", path: "Torpedoes", reason: "Files were deleted: choose the album again" });
    await useFiles("F1");
    expect(view().albums[0].tracks).toHaveLength(1);
    await deleteFromInbox("Torpedoes");
    expect(view().albums).toEqual([]);
    expect(view().left.map((l) => l.path)).not.toContain("Torpedoes");
  });

  it("changes a staged album, and drops names corrected for the old one", async () => {
    await scan(answer("One album", PLAN));
    await editAlbum("F1", { artist: "Tom", titles: { T1: "Mine" }, cover: "embedded" });
    expect(await findAlbum("F1", null)).toMatchObject([{ current: true }]);
    const [linked] = await findAlbum("F1", "https://musicbrainz.org/release-group/2cb36662-3560-4b90-a0a5-7924ac039490");
    await pickAlbum("F1", linked.id);
    expect(view().albums).toMatchObject([{ album: "Linked", artist: "TP", cover: "embedded", tracks: [{ to: "01 - Refugee.mp3" }, {}] }]);
  });

  it("refuses what it cannot use", async () => {
    await scan(answer("One album", PLAN));
    await expect(findAlbum("F9", null)).rejects.toThrow("No such folder");
    await expect(findAlbum("F1", "https://example.org/x")).rejects.toThrow("Not a link");
    await expect(pickAlbum("F1", "E9")).rejects.toThrow("No such edition");
  });
});
