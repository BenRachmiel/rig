// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { reverbApi } from "@/lib/reverb-api";
import type { SongID3 } from "@/types/api";
import { Immersive } from "./immersive";

vi.mock("./stage", () => ({ ViewToggle: () => null }));
vi.mock("@/hooks/use-audio-reactivity", () => ({ useAudioReactivity: () => ({ current: null }) }));
vi.mock("@/stores/settings-store", () => ({ useSettingsStore: () => "scope" }));

const song = { id: "1", title: "One", artist: "A", album: "X" } as SongID3;
const onSeek = vi.fn();
const onClose = vi.fn();
let root: Root;
const player = () => document.querySelector('[aria-label="Immersive player"]')!;
const controls = () => document.querySelector("#controls")!.closest(".opacity-0") === null;
const line = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Sung")!;

async function render(synced: boolean) {
  vi.spyOn(reverbApi, "getLyrics").mockResolvedValue([{ synced, line: [{ start: 1000, value: "Sung" }] }] as never);
  await act(async () => root.render(
    <Immersive song={song} position={1} isPlaying analyserNode={null} stage={null} controls={<p id="controls" />} swipe={{} as never} onSeek={onSeek} onPlay={vi.fn()} onClose={onClose} />,
  ));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Element.prototype.scrollTo = vi.fn() as never;
  vi.clearAllMocks();
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("puts the controls away, and a tap brings them before it does anything else", async () => {
  await render(true);
  expect(controls()).toBe(true);
  act(() => { vi.advanceTimersByTime(3000); });
  expect(controls()).toBe(false);
  // As a browser does it for a tap
  act(() => { line().focus(); line().click(); });
  expect(controls()).toBe(true);
  expect(onSeek).not.toHaveBeenCalled();
  act(() => line().click());
  expect(onSeek).toHaveBeenCalledExactlyOnceWith(1);
  act(() => (player().firstElementChild as HTMLElement).click());
  expect(controls()).toBe(false);
});

it("keeps the controls while they are held", async () => {
  await render(true);
  const press = (type: string) => act(() => { document.querySelector("#controls")!.dispatchEvent(new MouseEvent(type, { bubbles: true })); });
  press("pointerdown");
  act(() => { vi.advanceTimersByTime(10_000); });
  expect(controls()).toBe(true);
  press("pointerup");
  act(() => { vi.advanceTimersByTime(3000); });
  expect(controls()).toBe(false);
});

it("leaves lyrics without times out", async () => {
  await render(false);
  expect(player().textContent).not.toContain("Sung");
  expect(player().textContent).toContain("One");
});

it("closes with Escape, and when the browser leaves full screen", async () => {
  await render(true);
  act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
  expect(onClose).toHaveBeenCalledTimes(1);
  act(() => { document.dispatchEvent(new Event("fullscreenchange")); });
  expect(onClose).toHaveBeenCalledTimes(2);
});
