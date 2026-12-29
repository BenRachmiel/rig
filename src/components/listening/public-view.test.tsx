// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { demoListening } from "@/lib/listening-demo";
import { LISTENING_RANGES } from "@/lib/listening-api";
import type { Snapshot } from "@/types/public-stats";
import { PublicView } from "./public-view";

const snapshot = (showWhen: boolean): Snapshot => ({
  showWhen,
  covers: { "0": "/s/t/cover/aa", p: "/s/t/cover/bb" },
  photos: { [demoListening("30d").topArtists[0].name]: "p" },
  places: { [demoListening("30d").topSongs[0].id]: "3/11" },
  ranges: Object.fromEntries(
    LISTENING_RANGES.map(({ value }) => {
      const { bucket, series, byHour, ...rest } = demoListening(value);
      const stats = { ...rest, topArtists: rest.topArtists.map((a, i) => ({ ...a, albumId: String(i) })) };
      return [value, showWhen ? { ...stats, bucket, series, byHour } : stats];
    }),
  ) as unknown as Snapshot["ranges"],
});

let root: Root;
const fetched = vi.fn();
const render = (showWhen: boolean) =>
  act(async () => root.render(<PublicView name="Me" asOf="2026-03-04" snapshot={snapshot(showWhen)} />));
const text = () => document.body.textContent!;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetched);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("PublicView", () => {
  const about = ["Plays over time", "Time of day", "Peak hour", "Longest streak", "Busiest"];

  it("shows when only if the snapshot has it", async () => {
    await render(true);
    for (const title of about) expect(text()).toContain(title);
    await render(false);
    for (const title of about) expect(text()).not.toContain(title);
    expect(text()).toContain("Genres");
    expect(text()).toContain("as of Mar 4, 2026");
  });

  it("takes every cover from the snapshot and asks for nothing", async () => {
    await render(true);
    const sources = [...document.querySelectorAll("img")].map((img) => img.getAttribute("src")!);
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((src) => src.startsWith("/s/t/cover/"))).toBe(true);
    // The top list has the artist's photo, and a song its place
    expect(sources).toContain("/s/t/cover/bb");
    await act(async () => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === "Songs")!.click());
    expect(text()).toContain("3/11");
    expect(fetched).not.toHaveBeenCalled();
  });
});
