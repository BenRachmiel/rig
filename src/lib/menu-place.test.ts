import { describe, expect, it } from "vitest";
import { placeOnPhone } from "./menu-place";

const SCREEN = 844;
const MENU = 385;

describe("placeOnPhone", () => {
  it("goes above the thing where there is room", () => {
    expect(placeOnPhone({ top: 719, bottom: 775, finger: 750 }, MENU, SCREEN)).toEqual({ side: "top", y: 719 });
  });

  it("goes above the finger when the thing reaches too high", () => {
    const { side, y } = placeOnPhone({ top: 300, bottom: 700, finger: 600 }, MENU, SCREEN);
    expect(side).toBe("top");
    expect(y).toBeLessThan(600);
    expect(y).toBeGreaterThan(500);
  });

  it("goes below things near the top of the screen", () => {
    expect(placeOnPhone({ top: 244, bottom: 292, finger: 268 }, MENU, SCREEN)).toEqual({ side: "bottom", y: 292 });
  });

  it("takes the most room there is on a screen too low for it", () => {
    expect(placeOnPhone({ top: 280, bottom: 336, finger: 300 }, MENU, 390)).toEqual({ side: "top", y: 280 });
    expect(placeOnPhone({ top: 60, bottom: 100, finger: 80 }, MENU, 390)).toEqual({ side: "bottom", y: 100 });
  });
});
