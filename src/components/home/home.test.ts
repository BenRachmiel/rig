// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, createElement, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { pickDecade } from "@/lib/decade";
import { listeningApi, type ListeningStats } from "@/lib/listening-api";
import { reverbApi } from "@/lib/reverb-api";
import { useSettingsStore } from "@/stores/settings-store";
import type { AlbumSummary } from "@/types/api";
import { RIDGE_HEIGHT, RIDGE_ROWS, ridgePath } from "./ridge";
import { RidgeHero } from "./ridge-hero";
import { FromADecade, JumpBackIn } from "./shelves";
import { WeekLine } from "./week-line";

// Before the imports: the settings store takes hold of the storage as it is made
const store = vi.hoisted(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  return store;
});

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  store.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(component: ComponentType) {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(createElement(component)));
  return { container, root };
}

const album = (id: string) => ({ id, name: id, artist: "a", coverArt: "" }) as AlbumSummary;
const onlyIn = (...decades: number[]) =>
  vi.spyOn(reverbApi, "getAlbumsByYear").mockImplementation(async (from) => (decades.includes(from) ? [album(`${from}`)] : []));

describe("pickDecade", () => {
  it("picks a decade that has albums, another one than last time", async () => {
    onlyIn(1970, 1990);
    const seen = [];
    for (let i = 0; i < 4; i++) seen.push((await pickDecade(6))!.decade);
    expect([...seen].sort()).toEqual([1970, 1970, 1990, 1990]);
    expect(seen[0]).not.toBe(seen[1]);
    expect(seen[2]).toBe(seen[0]);
  });

  it("repeats the only decade there is, and gives nothing without years", async () => {
    onlyIn(1980);
    await pickDecade(6);
    expect((await pickDecade(6))!.decade).toBe(1980);
    onlyIn();
    expect(await pickDecade(6)).toBeNull();
  });
});

describe("shelves that may be absent", () => {
  it("shows nothing when nothing was played", async () => {
    vi.spyOn(reverbApi, "getAlbumList").mockResolvedValue([]);
    expect((await render(JumpBackIn)).container.innerHTML).toBe("");
  });

  it("names the decade", async () => {
    onlyIn(1990);
    expect((await render(FromADecade)).container.textContent).toContain("From the 1990s");
  });
});

describe("WeekLine", () => {
  const week = (plays: number) =>
    vi.spyOn(listeningApi, "get").mockResolvedValue({
      totals: { plays, seconds: 7200 },
      topArtists: plays ? [{ name: "Ferrous" }] : [],
    } as unknown as ListeningStats);

  it("sums up the week and links to it", async () => {
    week(3);
    const { container } = await render(WeekLine);
    expect(container.textContent).toContain("2h3 playsmostly Ferrous");
    expect(container.querySelector("a")!.getAttribute("href")).toBe("/listening");
  });

  it("is absent without plays", async () => {
    week(0);
    expect((await render(WeekLine)).container.innerHTML).toBe("");
  });
});

describe("ridgeline", () => {
  it("stays in its box, and moves without jumping from one row of the recording to the next", () => {
    const heights = (d: string) => d.slice(1).split("L").map((p) => Number(p.split(",")[1]));
    for (let row = 0; row < RIDGE_ROWS; row++) {
      expect(heights(ridgePath(row, 0)).every((y) => y >= 0 && y <= RIDGE_HEIGHT)).toBe(true);
    }
    const before = heights(ridgePath(3, 0.999));
    heights(ridgePath(3, 1)).forEach((y, i) => expect(Math.abs(y - before[i])).toBeLessThan(1));
  });

  function hero({ motion = true, reduced = false }) {
    useSettingsStore.setState({ homeMotion: motion });
    let seen: (entries: { isIntersecting: boolean }[]) => void = () => {};
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: typeof seen) {
        seen = callback;
      }
      observe() {}
      disconnect() {}
    });
    vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
    vi.useFakeTimers();
    return (isIntersecting: boolean) => seen([{ isIntersecting }]);
  }

  it("moves only while on screen", async () => {
    const see = hero({});
    const { container, root } = await render(RidgeHero);
    const line = () => container.querySelector("path")!.getAttribute("d");
    const still = line();
    vi.advanceTimersByTime(1000);
    expect(line()).toBe(still);
    see(true);
    vi.advanceTimersByTime(1000);
    expect(line()).not.toBe(still);
    see(false);
    const stopped = line();
    vi.advanceTimersByTime(1000);
    expect(line()).toBe(stopped);
    act(() => root.unmount());
  });

  it.each([
    ["unless motion is turned on", { motion: false }],
    ["when the system asks for less motion", { reduced: true }],
  ])("is still %s", async (_, options) => {
    const see = hero(options);
    const frames = vi.spyOn(globalThis, "requestAnimationFrame");
    const { root } = await render(RidgeHero);
    see(true);
    expect(frames).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it("starts and stops with the setting", async () => {
    const see = hero({ motion: false });
    const { container, root } = await render(RidgeHero);
    const line = () => container.querySelector("path")!.getAttribute("d");
    const still = line();
    act(() => useSettingsStore.setState({ homeMotion: true }));
    see(true);
    vi.advanceTimersByTime(1000);
    expect(line()).not.toBe(still);
    act(() => useSettingsStore.setState({ homeMotion: false }));
    const stopped = line();
    vi.advanceTimersByTime(1000);
    expect(line()).toBe(stopped);
    act(() => root.unmount());
  });
});
