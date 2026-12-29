// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { motionValue } from "motion/react";
import { AlbumUI } from "./album-ui";
import { reverbApi } from "@/lib/reverb-api";
import { useSettingsStore } from "@/stores/settings-store";
import type { SongID3 } from "@/types/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
const showNext = vi.hoisted(() => vi.fn());
vi.mock("./stage", () => ({ ReverbStage: () => <i data-stage />, ViewToggle: () => null, useNextView: () => ({ view: "scope", showNext }) }));
vi.mock("@/stores/settings-store", async () => {
  const { create } = await import("zustand");
  return {
    LYRICS_VIEWS: ["lines", "scroll", "side", "off"],
    useSettingsStore: create((set) => ({ lyricsView: "off", set: (key: string, value: string) => set({ [key]: value }) })),
  };
});

const session = vi.hoisted(() => ({
  state: { pool: [] as object[], queue: [] as object[], albumTrackIndex: 0, unshuffled: null, repeat: "off", annotations: {} },
  dispatch: vi.fn(), unqueue: vi.fn(), move: vi.fn(), end: vi.fn(),
}));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => session }));
const engine = vi.hoisted(() => ({ progress: 0, position: 0, buffered: 0, wantsPlay: true, pause: vi.fn(), nextTrack: vi.fn(), playAlbumTrack: vi.fn() }));
vi.mock("@/contexts/playback-context", () => ({ usePlayback: () => engine }));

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
  const noop = () => {};
  const onClose = vi.fn();
  const onImmersive = vi.fn();
  const render = (annotations = {}) => act(() => {
    Object.assign(session.state, { annotations, queue });
    root.render(<AlbumUI
      queue={queue} currentTrackIndex={0} pulled={motionValue<string | number>(0)}
      immersive={false} onImmersive={onImmersive} onClose={onClose} onAbandon={noop}
    />);
  });
  const mode = (name: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === name)!;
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

  it("lists the queue: plays, removes and moves", () => {
    render();
    act(() => mode("Queue").click());
    const rows = container.querySelectorAll<HTMLButtonElement>("ol li > button:first-child");
    expect(rows).toHaveLength(2);
    expect(rows[0].getAttribute("aria-current")).toBe("true");
    act(() => rows[1].click());
    expect(engine.playAlbumTrack).toHaveBeenCalledExactlyOnceWith(1);
    // The one that is on stays
    expect(button("Remove One from the queue")).toBeNull();
    act(() => button("Remove Two from the queue").click());
    expect(session.unqueue).toHaveBeenCalledExactlyOnceWith(1);
    const grip = button("Move Two, with the up and down arrow keys");
    act(() => { grip.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
    expect(session.move).not.toHaveBeenCalled();
    act(() => { grip.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
    expect(session.move).toHaveBeenCalledExactlyOnceWith(1, 0);
  });

  it("shows a mode in place of the visual on a phone, and its next kind when asked again", () => {
    render();
    act(() => mode("scope").click());
    expect(showNext).toHaveBeenCalledOnce();
    act(() => mode("Queue").click());
    expect(container.querySelector("[data-stage]")).toBeNull();
    act(() => mode("scope").click());
    expect(container.querySelector("[data-stage]")).not.toBeNull();
    expect(showNext).toHaveBeenCalledOnce();
    // The setting said "off", but they were asked for
    const lyrics = () => useSettingsStore.getState().lyricsView;
    act(() => mode("Lyrics").click());
    expect(lyrics()).toBe("lines");
    act(() => mode("Lyrics").click());
    expect(lyrics()).toBe("scroll");
  });

  it("has a menu that pauses what is on, and leads back to clips once there were any", async () => {
    render();
    const menu = async () => {
      await act(async () => button("More for One").click());
      return [...document.querySelectorAll("[role^=menuitem]")].map((item) => item.textContent);
    };
    const first = await menu();
    expect(first[0]).toBe("Pause");
    expect(first).not.toContain("Back to clips");
    session.state.pool = [{}];
    render();
    expect([...document.querySelectorAll("[role^=menuitem]")].map((item) => item.textContent)).toContain("Back to clips");
    session.state.pool = [];
  });

  it("answers the keyboard", () => {
    render();
    const press = (key: string) => act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key })); });
    press("Escape");
    expect(onClose).toHaveBeenCalledOnce();
    press(" ");
    expect(engine.pause).toHaveBeenCalledOnce();
    press("ArrowRight");
    expect(engine.nextTrack).toHaveBeenCalledOnce();
    press("f");
    expect(onImmersive).toHaveBeenCalledExactlyOnceWith(true);
  });
});
