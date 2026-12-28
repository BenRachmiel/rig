// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SyncedLyrics } from "./synced-lyrics";
import { reverbApi } from "@/lib/reverb-api";
import type { LyricsView } from "@/stores/settings-store";

vi.mock("@/stores/settings-store", async () => {
  const { create } = await import("zustand");
  return { useSettingsStore: create(() => ({ lyricsView: "scroll" })) };
});

// 1001 ms is a time that does not survive the trip to seconds and back
const synced = { lang: "eng", synced: true, line: [{ start: 1001, value: "one" }, { start: 2000, value: "" }, { start: 3000, value: "three" }] };

let container: HTMLDivElement;
let root: Root;
const onSeek = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  Element.prototype.scrollTo = vi.fn();
  vi.spyOn(reverbApi, "getLyrics").mockResolvedValue([synced]);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const render = (view: LyricsView, position: number) =>
  act(async () => root.render(<SyncedLyrics songId="1" view={view} position={position} onSeek={onSeek} />));
const buttons = () => [...container.querySelectorAll("button")];
const texts = () => buttons().map((b) => b.textContent);

describe("SyncedLyrics seeking", () => {
  it.each(["scroll", "side"] as const)("seeks to whichever line is chosen in the %s view", async (view) => {
    await render(view, 0);
    expect(texts()).toEqual(["one", "three"]);
    act(() => buttons()[1].click());
    act(() => buttons()[0].click());
    expect(onSeek.mock.calls).toEqual([[3], [1.001]]);
  });

  it("seeks to the sung line or the next one in the lines view", async () => {
    await render("lines", 1.5);
    expect(texts()).toEqual(["one", "three"]);
    buttons().forEach((b) => act(() => b.click()));
    expect(onSeek.mock.calls).toEqual([[1.001], [3]]);
  });

  it("restarts the shown line in the focus view", async () => {
    await render("focus", 4);
    act(() => buttons()[0].click());
    expect(onSeek).toHaveBeenCalledExactlyOnceWith(3);
  });

  it("lights the line that was sought, though its time comes back a fraction short", async () => {
    await render("lines", 1001 / 1000);
    expect(buttons()[0].textContent).toBe("one");
    expect(buttons()[0].parentElement?.className).toContain("text-foreground/90");
  });

  it.each(["scroll", "lines"] as const)("leaves unsynced lyrics as text in the %s view", async (view) => {
    vi.spyOn(reverbApi, "getLyrics").mockResolvedValue([{ lang: "eng", synced: false, line: [{ value: "words" }] }]);
    await render(view, 0);
    expect(container.textContent).toBe("words");
    expect(buttons()).toEqual([]);
  });
});
