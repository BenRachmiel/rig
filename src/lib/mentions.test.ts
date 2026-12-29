import { describe, expect, it } from "vitest";
import { findMentions, type Mention } from "./mentions";

const of = (kind: Mention["kind"], name: string): Mention => ({ name, kind, album: { artist: "Band", name: "Album" }, play: () => {} });
const marked = (text: string, mentions: Mention[]) => findMentions(text, mentions).flatMap((p) => (typeof p === "string" ? [] : p.text));

describe("findMentions", () => {
  it("takes a song only from quotation marks", () => {
    expect(marked('Time passed before "Time" and “Time,” were singles.', [of("track", "Time")])).toEqual(["Time", "Time"]);
  });

  it("takes an album as a whole word in its capitals, the longer name first", () => {
    const albums = [of("album", "The Bends"), of("album", "Kid A"), of("album", "Low")];
    expect(marked("After The Bends came Kid A, not Kid Amnesia, the bends or Low.", albums)).toEqual(["The Bends", "Kid A"]);
  });

  it("keeps all of the text, and names with symbols in them", () => {
    const pieces = findMentions('See "What? (Live)" now.', [of("track", "What? (Live)")]);
    expect(pieces.map((p) => (typeof p === "string" ? p : p.text)).join("")).toBe('See "What? (Live)" now.');
    expect(pieces).toHaveLength(3);
  });

  it("has nothing to do without names", () => {
    expect(findMentions("Words.", [])).toEqual(["Words."]);
  });
});
