import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EditionList } from "./album-finder";
import type { EditionOption } from "@/lib/ingest/types";

const option: EditionOption = {
  id: "E1", artist: "Bon Iver", album: "Bon Iver, Bon Iver", year: "2011", edition: "2 × CD, 10 + 3 tracks",
  matched: 13, total: 13, missing: 0, unplaced: [], inLibrary: false, current: false,
};
const html = (over: Partial<EditionOption> = {}) =>
  renderToStaticMarkup(<EditionList options={[{ ...option, ...over }]} disabled={false} onPick={() => {}} />);

describe("EditionList", () => {
  it("says how well an edition fits", () => {
    expect(html()).toContain("13 of 13 match");
    expect(html()).toContain("10 + 3 tracks");
    expect(html()).not.toContain("disabled=\"\"");
  });

  it("does not let an unusable one be picked", () => {
    for (const over of [{ inLibrary: true }, { current: true }, { unplaced: ["a.mp3"] }]) expect(html(over)).toContain("disabled=\"\"");
  });
});
