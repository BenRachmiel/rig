import { describe, it, expect } from "vitest";
import { editTags, isValidEdit } from "./track-edits";

describe("editTags", () => {
  it("turns a typed year into a number and an emptied one into a removal", () => {
    expect(editTags({ year: "1997", title: "a" })).toEqual({ year: 1997, title: "a" });
    expect(editTags({ year: "" })).toEqual({ year: null });
    expect(editTags({ title: "a" })).toEqual({ title: "a" });
  });

  it.each(["199", "19a7", "20245"])("refuses the year %j rather than dropping it", (year) => {
    expect(isValidEdit({ year })).toBe(false);
    expect(() => editTags({ year })).toThrow();
  });
});
