import { describe, expect, it } from "vitest";
import { candidate, folder, track } from "./fixtures";
import { checkPlan, describeChanges, leftFolders, mergePlan, stagePlan, type Inbox } from "./plan";
import type { AlbumEdits, Plan } from "./types";

const inbox = (): Inbox => ({
  folders: [
    folder("F1", "[1979] Torpedoes [CD]", [], ["C1:cover.jpg"]),
    folder("F2", "Torpedoes", [
      track("T1", "01 Refugee.mp3", 202, { title: "Refugee", genre: "Rock" }, { hasArt: true }),
      track("T2", "02 Evn the Losers.mp3", 240),
    ], [], ["rip.log", "notes.pdf"]),
    folder("F3", "Bootleg", [track("T3", "01.mp3", 999)]),
  ],
  candidates: [
    candidate("R1", "Tom Petty", "Torpedoes", "1979", [["Refugee", 203], ["Even the Losers", 239], ["Louisiana Rain", 356]]),
  ],
});
const plan = (over: Partial<Plan["imports"][0]> = {}): Plan => ({
  imports: [{ folders: ["F2"], release: "R1", tracks: { T1: "1-1", T2: "1-2" }, cover: null, ...over }],
  leave: [{ folder: "F3", reason: "Live" }],
});
const stage = (p: Plan, i = inbox(), edits: Record<string, AlbumEdits> = {}, existing: string | null = null) =>
  stagePlan(p, i, edits, async () => existing, "_slskd");

describe("checkPlan", () => {
  const errors = (p: Plan, i = inbox()) => checkPlan(p, i).errors.join("\n");

  it("passes a sound plan", () => {
    expect(checkPlan(plan(), inbox())).toEqual({ errors: [], doubts: [] });
  });

  it("wants every folder with audio exactly once", () => {
    expect(errors({ ...plan(), leave: [] })).toContain("F3 appears 0 times");
    expect(errors({ ...plan(), leave: [{ folder: "F3", reason: "" }, { folder: "F2", reason: "" }] })).toContain("F2 appears 2 times");
  });

  it("does not mind a mention of a folder with only pictures", () => {
    expect(errors({ ...plan(), leave: [...plan().leave, { folder: "F1", reason: "cover" }] })).toBe("");
  });

  it("wants every track, once, at a position that exists", () => {
    expect(errors(plan({ tracks: { T1: "1-1" } }))).toContain("no position for T2");
    expect(errors(plan({ tracks: { T1: "1-1", T2: "1-1" } }))).toContain("same position");
    expect(errors(plan({ tracks: { T1: "1-1", T2: "1-9" } }))).toContain("no position 1-9");
    expect(errors(plan({ tracks: { T1: "1-1", T2: "1-2", T3: "1-3" } }))).toContain("T3 not in this import's folders");
  });

  it("refuses made-up IDs and albums already in the library", () => {
    expect(errors(plan({ release: "R7" }))).toContain("no candidate R7");
    expect(errors(plan({ cover: "C9" }))).toContain("no image C9");
    const i = inbox();
    i.candidates[0].inLibrary = true;
    expect(errors(plan(), i)).toContain("ALREADY IN LIBRARY");
  });

  it("doubts a track that fits neither by title nor by length", () => {
    const { errors, doubts } = checkPlan(plan({ tracks: { T1: "1-3", T2: "1-2" } }), inbox());
    expect(errors).toEqual([]);
    expect(doubts).toHaveLength(1);
    expect(doubts[0]).toContain("Louisiana Rain");
  });
});

describe("mergePlan", () => {
  const entry = (folders: string[], cover: string | null = null, release = "R1") => ({ folders, release, tracks: {}, cover });
  const current: Plan = { imports: [entry(["F2"], "C1"), entry(["F4", "F5"], "none")], leave: [{ folder: "F3", reason: "Live" }] };

  it("lets the first plan choose no covers", () => {
    expect(mergePlan(null, { imports: [entry(["F1"], "archive")], leave: [] }).imports[0].cover).toBeNull();
  });

  it("keeps what the change does not mention", () => {
    expect(mergePlan(current, { imports: [], leave: [] })).toEqual(current);
    const change = { imports: [entry(["F3"], null, "R2")], leave: [{ folder: "F2", reason: "Later" }] };
    expect(mergePlan(current, change)).toEqual({ imports: [entry(["F3"], null, "R2"), current.imports[1]], leave: change.leave });
  });

  it("keeps the cover unless another is named", () => {
    const cover = (c: string | null) => mergePlan(current, { imports: [entry(["F2"], c)], leave: [] }).imports[0].cover;
    expect([cover(null), cover("embedded")]).toEqual(["C1", "embedded"]);
  });

  it("does not hide a disc that got lost", () => {
    const { imports, leave } = mergePlan(current, { imports: [entry(["F4"])], leave: [] });
    expect([...imports.flatMap((i) => i.folders), ...leave.map((l) => l.folder)]).not.toContain("F5");
  });
});

describe("stagePlan", () => {
  it("spells out names, tags and what goes", async () => {
    const [album] = await stage(plan());
    expect(album).toMatchObject({ dest: "Tom Petty/Torpedoes", year: "1979", genre: "Rock", problems: [] });
    expect(album.tracks.map((t) => t.to)).toEqual(["01 - Refugee.mp3", "02 - Even the Losers.mp3"]);
    expect(album.tracks[1].after).toEqual({
      title: "Even the Losers", artist: "Tom Petty", albumArtist: "Tom Petty", album: "Torpedoes",
      year: 1979, genre: "Rock", track: "2/3", disc: "1/1",
    });
    expect(album.warnings.join()).toContain("Louisiana Rain");
    expect(album.deletes).toEqual(["Torpedoes/rip.log"]);
  });

  it("names only a few of many missing tracks", async () => {
    const i = inbox();
    i.candidates = [candidate("R1", "A", "B", "1979", Array.from({ length: 20 }, (_, n) => ["Song " + n, 0]))];
    const [album] = await stage(plan(), i);
    expect(album.warnings.find((w) => w.startsWith("Not in this rip"))).toMatch(/1-3 Song 2, .*1-8 Song 7 and 12 more$/);
  });

  it("pairs a loose cover by name, whatever the model says about it", async () => {
    const [album] = await stage(plan());
    expect(album.cover).toBe("C1");
    expect(album.covers.map((c) => c.key)).toEqual(["C1", "embedded", "archive", "none"]);
    expect(leftFolders(plan(), inbox().folders, [album])).toEqual([{ id: "F3", path: "Bootleg", reason: "Live" }]);
  });

  it("offers a loose cover that does not match, but does not use it", async () => {
    const i = inbox();
    i.folders[0].path = "Some Girls";
    const albums = await stage(plan(), i);
    expect(albums[0].cover).toBe("embedded");
    expect(albums[0].covers.map((c) => c.key)).toContain("C1");
    expect(leftFolders(plan(), i.folders, albums).map((l) => l.path)).toContain("Some Girls");
  });

  it("applies the owner's corrections", async () => {
    const [album] = await stage(plan(), inbox(), { F2: { artist: "TP", titles: { T1: "Refugee (Live)" } } });
    expect(album.dest).toBe("TP/Torpedoes");
    expect(album.tracks[0].to).toBe("01 - Refugee (Live).mp3");
    expect(album.tracks[0].after).toMatchObject({ artist: "TP", albumArtist: "TP" });
  });

  it("blocks what cannot be imported", async () => {
    const problems = async (edits: AlbumEdits, existing?: string) => (await stage(plan(), inbox(), { F2: edits }, existing))[0].problems.join();
    expect(await problems({}, "Tom Petty/torpedoes")).toContain("already in the library");
    expect(await problems({ album: ".." })).toContain("cannot be used");
    expect(await problems({ titles: { T1: "" } })).toContain("cannot be used");
    expect(await problems({ year: "79" })).toContain("four digits");
    expect(await problems({ titles: { T1: "x".repeat(300) } })).toContain("too long");
  });

  it("numbers discs only when there are several", async () => {
    const i = inbox();
    i.candidates[0].tracks[2].position = "2-1";
    const [album] = await stage(plan({ tracks: { T1: "2-1", T2: "1-2" } }), i);
    expect(album.tracks.map((t) => [t.to, t.after.track, t.after.disc])).toEqual([
      ["1-02 - Even the Losers.mp3", "2/2", "1/2"],
      ["2-01 - Louisiana Rain.mp3", "1/1", "2/2"],
    ]);
  });
});

describe("describeChanges", () => {
  it("says what is different", async () => {
    const [before] = await stage(plan());
    const [after] = await stage(plan({ cover: "embedded" }), inbox(), { F2: { titles: { T1: "R" } } });
    expect(describeChanges(before, after)).toEqual([
      "Cover: [1979] Torpedoes [CD]/cover.jpg → Already in the files",
      "01 - Refugee.mp3 → 01 - R.mp3",
    ]);
    expect(describeChanges(before, before)).toEqual([]);
    expect(describeChanges(undefined, before)).toEqual(["Newly staged"]);
  });
});
