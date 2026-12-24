import { describe, expect, it } from "vitest";
import { candidate, folder, track } from "./fixtures";
import { describeInbox, parseAnswer } from "./prompt";

describe("parseAnswer", () => {
  const plan = { imports: [{ folders: ["F1"], release: "R1", tracks: { T1: "1-1" } }], leave: [] };

  it("reads an answer, fenced or not", () => {
    const text = JSON.stringify({ reply: "Hi", search: [], plan });
    const read = parseAnswer("```json\n" + text + "\n```");
    expect(read).toEqual(parseAnswer(text));
    expect(read.plan!.imports[0].cover).toBeNull();
  });

  it("takes null for no change", () => {
    expect(parseAnswer('{"reply":"Hi","search":[],"plan":null}').plan).toBeNull();
  });

  it("refuses other shapes", () => {
    for (const bad of [
      "no json", '{"plan":null}', '{"reply":"x","plan":[]}', '{"reply":"x","search":[1]}',
      '{"reply":"x","plan":{"imports":[{"folders":"F1"}],"leave":[]}}', '{"reply":"x","plan":{"imports":[],"leave":[{}]}}',
    ]) expect(() => parseAnswer(bad), bad).toThrow();
  });
});

describe("describeInbox", () => {
  it("quotes names, marks what is in the library and keeps the conversation apart", () => {
    const text = describeInbox(
      [folder("F1", 'A "B"', [track("T1", "a.mp3", 100)]), folder("F2", "Art", [], ["C1:cover.jpg"])],
      [candidate("R1", "A", "B", "1999", [["a", 100]], { inLibrary: true })],
      { imports: [], leave: [] },
      [{ role: "owner", text: "Skip it" }],
    );
    expect(text).toContain('F1 folder="A \\"B\\""');
    expect(text).toContain("T1 100s file=\"a.mp3\" (untagged)");
    expect(text).toContain("C1 image");
    expect(text).toContain("1 tracks, ALREADY IN LIBRARY");
    expect(text).toContain("already dealt with");
    expect(text).toContain("Owner: Skip it");
  });
});
