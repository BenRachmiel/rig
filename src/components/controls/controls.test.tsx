// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { MotionGlobalConfig } from "motion/react";
import { createRoot } from "react-dom/client";
import { useLibraryStore } from "@/stores/library-store";
import { useNavStore } from "@/stores/nav-store";
import { Controls } from "./controls";

const at = vi.hoisted(() => ({ path: "/library" }));
const engine = { song: { id: "1", title: "One", artist: "AC/DC", album: "X", albumId: "a1", path: "/music/ACDC/X/01 - One.mp3", duration: 100 } as object | null, progress: 0, position: 0, buffered: 0, wantsPlay: false, pause: vi.fn(), resume: vi.fn(), seek: vi.fn(), nextTrack: vi.fn(), previousTrack: vi.fn() };
const queue = [{ key: 1, song: engine.song }, { key: 2, song: { ...engine.song, id: "2", title: "Two" } }];
const session = { state: { annotations: {}, queue, albumTrackIndex: 0, unshuffled: null, repeat: "off" }, end: vi.fn() };
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useRouter: () => ({ push, prefetch: () => {} }) }));
vi.mock("@/hooks/use-me", () => ({ useIsAdmin: () => false }));
vi.mock("@/contexts/playback-context", () => ({ usePlayback: () => engine }));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => session }));
vi.mock("@/hooks/use-favorite", () => ({ useFavorite: () => [false, vi.fn()] }));
vi.mock("@/hooks/use-waveform", () => ({ useWaveform: () => ({ buffered: 0 }) }));

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("offers pause for a track that is on its way but not yet sounding", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  engine.wantsPlay = true;
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<Controls />));
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Pause"]')!.click());
  expect(engine.pause).toHaveBeenCalled();
  engine.wantsPlay = false;
  act(() => root.unmount());
});

it("leads to the full player, the album and the artist", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<Controls />));
  const href = (text: string) => [...container.querySelectorAll("a")].find((a) => a.textContent === text)?.getAttribute("href");
  expect(container.querySelector('[aria-label="Open full player"]')).not.toBeNull();
  expect([...container.querySelectorAll("button")].some((b) => b.textContent === "One")).toBe(true);
  expect(href("X")).toBe("/library-album/a1");
  expect(href("AC/DC")).toBe("/library/ACDC");
  act(() => root.unmount());
});

describe("on a phone", () => {
  let container: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  const render = () => act(async () => root.render(<Controls />));
  const find = (label: string) => container.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  const console_ = () => find("Main")!.parentElement!;
  const display = () => console_().querySelector<HTMLElement>('[aria-label^="Open full player"]');
  const opened = () => useNavStore.getState().layers.player;
  const pill = () => [...container.querySelectorAll<HTMLElement>('[aria-label^="Open full player"]')].find((el) => el !== display());
  const [COVER, WORDS] = [0, 1];
  const touch = (el: Element, type: string, x = 0, y = 0) =>
    act(async () => { el.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches: [{ clientX: x, clientY: y }] })); });
  const closePlayer = () => act(() => {
    window.history.replaceState(null, "", "/");
    useNavStore.getState().showLayers({ player: false });
  });
  /** From 100, 100 by way of each point; a touch that is let go is a click too, if a browser thinks it short enough. */
  const drag = async (zone: number, ...points: [number, number][]) => {
    const el = display()!.children[zone];
    await touch(el, "touchstart", 100, 100);
    for (const [x, y] of points) await touch(el, "touchmove", x, y);
    return async () => {
      await touch(el, "touchend");
      await act(async () => (el as HTMLElement).click());
    };
  };

  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, width: 200 } as DOMRect);
    vi.clearAllMocks();
    MotionGlobalConfig.skipAnimations = true;
    at.path = "/library";
    Object.assign(engine, { song: queue[0].song, position: 40, progress: 0.4 });
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    await render();
  });
  afterEach(() => {
    act(() => {
      root.unmount();
      useNavStore.getState().hideMenu(false);
    });
    closePlayer();
    document.body.replaceChildren();
    MotionGlobalConfig.skipAnimations = false;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("opens the player at a tap anywhere on the song", async () => {
    await (await drag(WORDS))();
    expect(opened()).toBe(true);
  });

  it("opens the player when the song is dragged up, once", async () => {
    await (await drag(COVER, [100, 85], [110, 40]))();
    expect(opened()).toBe(true);
    closePlayer();
    await (await drag(WORDS, [100, 85]))();
    expect(opened()).toBe(false);
  });

  it("scrubs from where the song is, and only seeks when let go", async () => {
    const release = await drag(WORDS, [112, 100], [162, 105]);
    // 50 of 200 px, of 100 s
    expect(container.textContent).toContain("1:05 +0:25");
    expect(engine.seek).not.toHaveBeenCalled();
    await release();
    expect(engine.seek).toHaveBeenCalledExactlyOnceWith(65);
    expect(container.textContent).not.toContain("+0:25");
    expect(opened()).toBe(false);
  });

  it("gives a scrub up when slid up, and takes it on again", async () => {
    const release = await drag(WORDS, [112, 100], [162, 20]);
    expect(container.textContent).toContain("Let go to cancel");
    await release();
    expect(engine.seek).not.toHaveBeenCalled();
    await (await drag(WORDS, [112, 100], [162, 20], [62, 90]))();
    expect(engine.seek).toHaveBeenCalledExactlyOnceWith(15);
  });

  it("skips by the cover, back only when there is something to follow", async () => {
    await (await drag(COVER, [80, 100], [60, 100]))();
    await vi.waitFor(() => expect(engine.nextTrack).toHaveBeenCalledOnce());
    await (await drag(COVER, [120, 100], [140, 100]))();
    await vi.waitFor(() => expect(engine.previousTrack).toHaveBeenCalledOnce());
    await (await drag(COVER, [85, 100]))();
    expect(engine.nextTrack).toHaveBeenCalledOnce();
    expect(opened()).toBe(false);
    expect(engine.seek).not.toHaveBeenCalled();
  });

  it("takes a touch that opened a menu for nothing else", async () => {
    document.body.appendChild(document.createElement("div")).setAttribute("role", "menu");
    await (await drag(WORDS, [150, 100]))();
    await (await drag(COVER, [60, 100]))();
    await (await drag(COVER, [100, 20]))();
    expect(engine.seek).not.toHaveBeenCalled();
    expect(engine.nextTrack).not.toHaveBeenCalled();
    expect(opened()).toBe(false);
  });

  it("is a pill while the menu is away, which names a song that comes on", async () => {
    const out = (el: HTMLElement) => el.closest("[inert]") !== null;
    expect([out(display()!), out(pill()!)]).toEqual([false, true]);
    act(() => useNavStore.getState().hideMenu(true));
    expect([out(display()!), out(pill()!)]).toEqual([true, false]);
    vi.useFakeTimers();
    engine.song = queue[1].song;
    await render();
    expect(pill()!.textContent).toContain("TwoAC/DC");
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(pill()!.textContent).not.toContain("TwoAC/DC");
  });

  it("brings the menu back for the keyboard", () => {
    act(() => useNavStore.getState().hideMenu(true));
    act(() => find("Main")!.querySelector("a")!.focus());
    expect(useNavStore.getState().menuHidden).toBe(false);
  });

  it("is only the way around with nothing on", async () => {
    engine.song = null;
    await render();
    expect(find("Player")).toBeNull();
    expect(pill()).toBeUndefined();
    expect([...find("Main")!.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Home", "Library", "Reverb", "Stats"]);
  });

  it("opens the index, and puts it away for another page, Escape or a choice", async () => {
    const index = () => !find("Index")!.hasAttribute("inert");
    const toggle = () => act(async () => { container.querySelector<HTMLElement>("[aria-controls=index]")!.click(); });
    expect(index()).toBe(false);
    await toggle();
    expect(index()).toBe(true);
    at.path = "/stats";
    await render();
    expect(index()).toBe(false);
    await toggle();
    act(() => { find("Index")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(index()).toBe(false);
    await toggle();
    act(() => [...find("Index")!.querySelectorAll("button")].find((b) => b.textContent!.startsWith("Settings"))!.click());
    expect(index()).toBe(false);
    expect(useNavStore.getState().settingsOpen).toBe(true);
    act(() => useNavStore.getState().closeSettings());
  });

  it("leads from the index to the library's own search", async () => {
    await act(async () => { [...find("Index")!.querySelectorAll("button")].find((b) => b.textContent!.startsWith("Search"))!.click(); });
    expect(push).toHaveBeenCalledExactlyOnceWith("/library");
    expect(useLibraryStore.getState().searchWanted).toBe(true);
    useLibraryStore.getState().wantSearch(false);
  });

  it("closes the index at the browser's Back", async () => {
    const watcher = { onclose: () => {}, destroy: vi.fn() };
    vi.stubGlobal("CloseWatcher", vi.fn(function () { return watcher; }));
    await act(async () => { container.querySelector<HTMLElement>("[aria-controls=index]")!.click(); });
    act(() => watcher.onclose());
    expect(find("Index")!.hasAttribute("inert")).toBe(true);
    expect(watcher.destroy).toHaveBeenCalled();
  });

  it("puts the index away for the player", async () => {
    await act(async () => { container.querySelector<HTMLElement>("[aria-controls=index]")!.click(); });
    act(() => useNavStore.getState().showLayers({ player: true }));
    act(() => useNavStore.getState().showLayers({ player: false }));
    expect(find("Index")!.hasAttribute("inert")).toBe(true);
  });
});

it("is still there to animate away when playback ends", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<Controls />));
  engine.song = null;
  await act(async () => root.render(<Controls />));
  expect(container.textContent).toContain("One");
  act(() => root.unmount());
});

/** The desktop's line, in the page, for its keys. */
async function desktop() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const render = () => act(async () => root.render(<Controls />));
  await render();
  const at = (label: string) => container.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  const press = (key: string, init: KeyboardEventInit = {}, target: Element = document.body) =>
    act(async () => { target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })); });
  return { container, render, at, press, leave: () => { act(() => root.unmount()); container.remove(); } };
}

it("has the places with nothing playing, and no player", async () => {
  engine.song = null;
  at.path = "/library";
  const line = await desktop();
  const places = [...line.container.querySelectorAll('nav [role="link"]')];
  expect(places.map((p) => p.textContent)).toEqual(["rig", "Home", "Library", "Reverb", "Stats", "Keys"]);
  expect(places.filter((p) => p.getAttribute("aria-current")).map((p) => p.textContent)).toEqual(["Library"]);
  expect(line.at("Play")).toBeNull();
  expect(line.at("Seek")).toBeNull();
  line.leave();
  engine.song = queue[0].song;
});

it("opens and closes the search with Ctrl K, but not from a field, and leaves it behind on another page", async () => {
  const line = await desktop();
  const field = line.container.appendChild(document.createElement("input"));
  await line.press("k", { ctrlKey: true }, field);
  expect(line.at("Search")).toBeNull();
  await line.press("k", { ctrlKey: true });
  expect(line.at("Search")).not.toBeNull();
  await line.press("k", { ctrlKey: true }, line.container.querySelector("[role=combobox]")!);
  expect(line.at("Search")).toBeNull();
  await line.press("k", { ctrlKey: true });
  at.path = "/stats";
  await line.render();
  expect(line.at("Search")).toBeNull();
  line.leave();
});

it("leaves the keys to what covers it", async () => {
  const line = await desktop();
  line.container.inert = true;
  line.container.setAttribute("inert", "");
  await line.press("k", { ctrlKey: true });
  expect(line.at("Search")).toBeNull();
  line.leave();
});

it("pauses and plays with Space, unless it is typed", async () => {
  engine.pause.mockClear();
  engine.resume.mockClear();
  const line = await desktop();
  await line.press(" ", {}, line.container.appendChild(document.createElement("input")));
  expect(engine.resume).not.toHaveBeenCalled();
  await line.press(" ");
  expect(engine.resume).toHaveBeenCalledOnce();
  engine.wantsPlay = true;
  await line.render();
  await line.press(" ");
  expect(engine.pause).toHaveBeenCalledOnce();
  engine.wantsPlay = false;
  line.leave();
});

it("gives the keyboard to what rises, and back to the button that raised it", async () => {
  const line = await desktop();
  const button = line.container.querySelector<HTMLElement>('[aria-label="Queue"]')!;
  button.focus();
  await act(async () => button.click());
  expect(document.activeElement).toBe(line.container.querySelector("section"));
  await line.press("Escape", {}, document.activeElement!);
  expect(document.activeElement).toBe(button);
  line.leave();
});

it("raises the queue, which Escape puts away and Clear ends", async () => {
  const line = await desktop();
  const queue = () => line.container.querySelector("section");
  await act(async () => line.container.querySelector<HTMLElement>('[aria-label="Queue"]')!.click());
  expect(queue()?.textContent).toContain("2 tracks · 3:20");
  act(() => [...queue()!.querySelectorAll("button")].find((b) => b.textContent === "Clear")!.click());
  expect(session.end).toHaveBeenCalledOnce();
  await line.press("Escape");
  expect(queue()).toBeNull();
  line.leave();
});
