import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { candidate, folder, track } from "@/lib/ingest/fixtures";
import { stagePlan } from "@/lib/ingest/plan";
import { AlbumReview, sharedChanges } from "./album-review";

const folders = [folder("F1", "Album", [track("T1", "a.mp3", 10, { title: "One", artist: "A" }), track("T2", "b.mp3", 20, { title: "Tow", artist: "A" })])];
const candidates = [candidate("R1", "A", "Album", "1999", [["One", 10], ["Two", 20]])];
const [album] = await stagePlan(
  { imports: [{ folders: ["F1"], release: "R1", tracks: { T1: "1-1", T2: "1-2" }, cover: null }], leave: [] },
  { folders, candidates }, {}, async () => null, "_slskd",
);
const html = (over = {}) => renderToStaticMarkup(<AlbumReview album={{ ...album, ...over }} disabled={false} onEdit={() => {}} onPick={async () => {}} onUseFiles={() => {}} onUpload={() => {}} onImport={() => {}} />);

describe("AlbumReview", () => {
  it("says once what changes on every track", () => {
    expect(sharedChanges(album.tracks)).toEqual(["albumArtist", "album", "year", "disc"]);
    expect(html().match(/Album artist/g)).toHaveLength(1);
    expect(html()).toContain("<del class=\"text-muted-foreground\">Tow</del>");
  });

  it("offers the files' titles where MusicBrainz has others", () => {
    expect(html()).toContain("Use “Tow”");
    expect(html()).not.toContain("Use “One”");
  });

  it("shows each track's lyrics", () => {
    const [one, two] = album.tracks;
    const shown = html({ tracks: [{ ...one, lyrics: { state: "synced", text: "[00:01.00] La" } }, { ...two, lyrics: { state: "missing", text: "" } }] });
    expect(shown).toContain("[00:01.00] La");
    expect(shown).toContain("No lyrics found");
  });

  it("cannot be approved while there is a problem", () => {
    const approve = /<button[^>]*>Approve/;
    expect(html().match(approve)![0]).not.toContain("disabled=\"\"");
    const blocked = html({ problems: ["Already there"] });
    expect(blocked).toContain("Already there");
    expect(blocked.match(approve)![0]).toContain("disabled=\"\"");
  });

  it("has nothing left to change once imported", () => {
    const done = html({ status: "imported" });
    expect(done).toContain("Imported");
    expect(done).not.toContain("<input");
  });
});
