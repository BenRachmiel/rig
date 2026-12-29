import { describe, expect, it } from "vitest";
import { same, withoutEdition } from "./lookup";

describe("names", () => {
  it("match across typographic quotes and dashes", () => {
    expect(same("What’s Going On", "What's Going On")).toBe(true);
    expect(same("Jay‐Z", "jay-z")).toBe(true);
    expect(same("“Heroes”", "“Heroes”")).toBe(true);
    expect(same("“Heroes”", "Heroes")).toBe(true);
  });

  it("can be tried without any number of editions", () => {
    expect(withoutEdition("Album (Deluxe) [Remastered]")).toBe("Album");
    expect(withoutEdition("(What's the Story) Morning Glory?")).toBe("(What's the Story) Morning Glory?");
    expect(withoutEdition("Weezer (Green Album)")).toBe("Weezer (Green Album)");
  });
});
