// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AlbumUI } from "./album-ui";
import { reverbApi } from "@/lib/reverb-api";
import type { AlbumWithSongsID3 } from "@/types/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("./stage", () => ({ ReverbStage: () => null }));
vi.mock("@/stores/settings-store", async () => {
  const { create } = await import("zustand");
  return { LYRICS_VIEWS: ["off", "lines"], useSettingsStore: create(() => ({ lyricsView: "off" })) };
});

const album = {
  name: "X", artist: "A", songCount: 2,
  song: [
    { id: "1", title: "One", artist: "A", duration: 100, starred: "2026-01-01T00:00:00Z", userRating: 3 },
    { id: "2", title: "Two", artist: "A", duration: 100 },
  ],
} as AlbumWithSongsID3;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("AlbumUI", () => {
  const onAnnotate = vi.fn();
  const onSelectTrack = vi.fn();
  const noop = () => {};
  const render = (annotations = {}) => act(() => root.render(
    <AlbumUI
      album={album} currentTrackIndex={0} progress={0} position={0} isPlaying analyserNode={null}
      onPauseToggle={noop} onNextTrack={noop} onPrevTrack={noop} onSeek={noop}
      onSelectTrack={onSelectTrack} annotations={annotations} onAnnotate={onAnnotate}
    />,
  ));
  const button = (label: string) => container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: noop, removeEventListener: noop }));
  });

  it("reads the star and rating from the album, then from this session's changes", () => {
    render();
    expect(button("Favorite").getAttribute("aria-pressed")).toBe("true");
    expect(button("3 stars").getAttribute("aria-pressed")).toBe("true");
    render({ 1: { starred: false, rating: 5 } });
    expect(button("Favorite").getAttribute("aria-pressed")).toBe("false");
    expect(button("5 stars").getAttribute("aria-pressed")).toBe("true");
  });

  it("takes a star back when saving it fails", async () => {
    vi.spyOn(reverbApi, "unstar").mockRejectedValue(new Error("down"));
    render();
    await act(async () => button("Favorite").click());
    expect(onAnnotate.mock.calls).toEqual([["1", { starred: false }], ["1", { starred: true }]]);
  });

  it("lists the tracks in the drawer and plays the one chosen", () => {
    render();
    act(() => button("Show lyrics and tracks").click());
    const rows = container.querySelectorAll<HTMLButtonElement>("ol button");
    expect(rows).toHaveLength(2);
    expect(rows[0].getAttribute("aria-current")).toBe("true");
    act(() => rows[1].click());
    expect(onSelectTrack).toHaveBeenCalledExactlyOnceWith(1);
  });
});
