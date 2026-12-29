// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AlbumUI } from "./album-ui";
import { reverbApi } from "@/lib/reverb-api";
import type { SongID3 } from "@/types/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("./stage", () => ({ ReverbStage: () => null }));
vi.mock("@/stores/settings-store", async () => {
  const { create } = await import("zustand");
  return { LYRICS_VIEWS: ["off", "lines"], useSettingsStore: create(() => ({ lyricsView: "off" })) };
});

const session = vi.hoisted(() => ({ state: { unshuffled: null, repeat: "off", annotations: {} }, dispatch: vi.fn() }));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => session }));

const queue = ([
    { id: "1", title: "One", artist: "A", duration: 100, starred: "2026-01-01T00:00:00Z", userRating: 3 },
    { id: "2", title: "Two", artist: "A", duration: 100 },
] as SongID3[]).map((song, key) => ({ key, song }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("AlbumUI", () => {
  const onSelectTrack = vi.fn();
  const onRemove = vi.fn();
  const onMove = vi.fn();
  const noop = () => {};
  const render = (annotations = {}) => act(() => {
    session.state.annotations = annotations;
    root.render(<AlbumUI
      queue={queue} currentTrackIndex={0} progress={0} position={0} isPlaying analyserNode={null}
      onPauseToggle={noop} onNextTrack={noop} onPrevTrack={noop} onSeek={noop}
      onRemove={onRemove} onMove={onMove}
      onSelectTrack={onSelectTrack}
    />);
  });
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
    expect(session.dispatch.mock.calls).toEqual([false, true].map((starred) => [{ type: "ANNOTATE", songId: "1", change: { starred } }]));
  });

  it("lists the queue in the drawer: plays, removes and moves", () => {
    render();
    act(() => button("Show lyrics and queue").click());
    const rows = container.querySelectorAll<HTMLButtonElement>("ol li > button:first-child");
    expect(rows).toHaveLength(2);
    expect(rows[0].getAttribute("aria-current")).toBe("true");
    act(() => rows[1].click());
    expect(onSelectTrack).toHaveBeenCalledExactlyOnceWith(1);
    // The one that is on stays
    expect(button("Remove One from the queue")).toBeNull();
    act(() => button("Remove Two from the queue").click());
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(1);
    const grip = button("Move Two, with the up and down arrow keys");
    act(() => { grip.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
    expect(onMove).not.toHaveBeenCalled();
    act(() => { grip.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
    expect(onMove).toHaveBeenCalledExactlyOnceWith(1, 0);
  });
});
