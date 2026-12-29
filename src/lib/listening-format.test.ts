import { describe, it, expect } from "vitest";
import { formatBucket, formatHour, formatHourShort, formatListenTime, localDay, longDate, peakHour } from "./listening-format";

describe("localDay", () => {
  const late = new Date("2026-03-04T23:30:00Z");

  it.each([
    [{}, "2026-03-04"],
    [{ tz: "60" }, "2026-03-05"],
    [{ tz: "-60" }, "2026-03-04"],
    [{ tz: "-600", zone: "Asia/Tokyo" }, "2026-03-05"],
  ])("is the date on clock %j", (clock, day) => {
    expect(localDay(clock, late)).toBe(day);
  });

  it("is what longDate reads", () => {
    expect(longDate(localDay({ zone: "UTC" }, late))).toBe("Mar 4, 2026");
  });
});

describe("formatListenTime", () => {
  it.each([
    [0, "0 min"],
    [20, "<1 min"],
    [90, "2 min"],
    [2700, "45 min"],
    [3600, "1h"],
    [45000, "12h 30m"],
    [400000, "111h"],
  ])("%is -> %s", (secs, want) => expect(formatListenTime(secs)).toBe(want));
});

describe("formatHour", () => {
  it.each([
    [0, "12 AM"],
    [9, "9 AM"],
    [12, "12 PM"],
    [13, "1 PM"],
    [23, "11 PM"],
  ])("%i -> %s", (h, want) => expect(formatHour(h)).toBe(want));
});

describe("formatHourShort", () => {
  it.each([
    [0, "12a"],
    [6, "6a"],
    [12, "12p"],
    [18, "6p"],
  ])("%i -> %s", (h, want) => expect(formatHourShort(h)).toBe(want));
});

describe("formatBucket", () => {
  it("formats days without shifting across timezones", () => {
    expect(formatBucket("2026-12-22", "day")).toBe("Dec 22");
    expect(formatBucket("2026-01-01", "day")).toBe("Jan 1");
    expect(formatBucket("2026-12-22", "day", true)).toBe("Tue, Dec 22");
  });

  it("formats months, with the year when long", () => {
    expect(formatBucket("2026-12", "month")).toBe("Dec");
    expect(formatBucket("2026-01", "month")).toBe("Jan '26");
    expect(formatBucket("2026-12", "month", true)).toBe("December 2026");
  });
});

describe("peakHour", () => {
  it("returns the busiest hour", () => {
    const hours = Array<number>(24).fill(0);
    hours[21] = 9;
    hours[10] = 4;
    expect(peakHour(hours)).toBe(21);
  });

  it("is null when nothing was played", () => {
    expect(peakHour(Array<number>(24).fill(0))).toBeNull();
  });
});
