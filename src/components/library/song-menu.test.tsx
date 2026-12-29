// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";
import type { SongID3 } from "@/types/api";

const session = vi.hoisted(() => ({
  state: { annotations: {} as Record<string, { rating?: number; starred?: boolean }> },
  dispatch: vi.fn(),
  enqueue: vi.fn(() => false),
  playSongs: vi.fn(),
}));
const onPhone = vi.hoisted(() => ({ matches: false }));
const api = vi.hoisted(() => ({
  findAlbum: vi.fn(), star: vi.fn(async () => {}), unstar: vi.fn(async () => {}), setRating: vi.fn(async () => {}),
}));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => session }));
vi.mock("@/lib/reverb-api", () => ({ reverbApi: api }));

import { artistMenu, SongContextMenu, SongMenu, songsOf } from "./song-menu";

const song = { id: "s1", title: "Refugee", albumId: "a1", artist: "TP", path: "TP/Torpedoes/01.mp3", userRating: 3 } as SongID3;
const onRow = vi.fn();
/** Base UI's 500 ms, and some to spare. */
const LONG_PRESS_MS = 550;
let root: Root;

const row = () => document.querySelector<HTMLElement>("[data-row]")!;
const item = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) => (i.getAttribute("aria-label") ?? i.textContent)?.startsWith(name));
const render = (more: Partial<React.ComponentProps<typeof SongContextMenu>> = {}) =>
  act(async () => root.render(
    <SongContextMenu songs={async () => [song]} title="Refugee" {...more}>
      <button data-row onClick={onRow}>Refugee</button>
    </SongContextMenu>,
  ));
const rightClick = () =>
  act(async () => { row().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
const hold = async (el: HTMLElement) => {
  const start = Object.assign(new Event("touchstart", { bubbles: true, cancelable: true }), { touches: [{ clientX: 5, clientY: 5 }] });
  await act(async () => { el.dispatchEvent(start); });
  await act(() => new Promise((done) => setTimeout(done, LONG_PRESS_MS)));
};
const menus = () => document.querySelectorAll('[role="menu"]').length;
const choose = (name: string) => act(async () => item(name)!.click());

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  onPhone.matches = false;
  vi.stubGlobal("matchMedia", () => onPhone);
  document.elementFromPoint = () => row();
  vi.clearAllMocks();
  session.state.annotations = {};
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("a song's menu", () => {
  it("opens at a right click, in place of the browser's own", async () => {
    await render();
    expect(document.querySelector('[role="menu"]')).toBeNull();
    const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    await act(async () => { row().dispatchEvent(e); });
    expect(e.defaultPrevented).toBe(true);
    expect(item("View album")!.getAttribute("href")).toBe("/library-album/a1");
    expect(item("View artist")!.getAttribute("href")).toBe("/library/TP");
  });

  it("does not click what is under the finger when a long press is let go", async () => {
    await render();
    await rightClick();
    await act(async () => row().click());
    expect(onRow).not.toHaveBeenCalled();
    await choose("Play next");
    await act(async () => row().click());
    expect(onRow).toHaveBeenCalledOnce();
  });

  it("keeps the browser from clicking in the menu that came up under the finger", async () => {
    await render();
    const letGo = async () => {
      const end = new Event("touchend", { bubbles: true, cancelable: true });
      await act(async () => { row().dispatchEvent(end); });
      return end.defaultPrevented;
    };
    expect(await letGo()).toBe(false);
    await hold(row());
    expect(await letGo()).toBe(true);
    expect(menus()).toBe(1);
  });

  it("plays only the song, or what its list says", async () => {
    await render();
    await rightClick();
    await choose("Play");
    expect(session.playSongs).toHaveBeenCalledWith([song], undefined);
    const play = vi.fn();
    await render({ play });
    await rightClick();
    await choose("Play");
    expect(play).toHaveBeenCalledOnce();
  });

  it("changes a rating, takes it off again, and goes by a change made since", async () => {
    await render();
    await rightClick();
    await choose("Rate 5 stars");
    expect(api.setRating).toHaveBeenLastCalledWith("s1", 5);
    expect(session.dispatch).toHaveBeenLastCalledWith({ type: "ANNOTATE", songId: "s1", change: { rating: 5 } });
    session.state.annotations = { s1: { rating: 5, starred: true } };
    await rightClick();
    await choose("Remove the rating");
    expect(api.setRating).toHaveBeenLastCalledWith("s1", 0);
    await rightClick();
    await choose("Remove from favorites");
    expect(api.unstar).toHaveBeenCalledWith("s1");
  });

  it("opens at a long press, and lets the next press through once it has closed", async () => {
    await render();
    await hold(row());
    expect(menus()).toBe(1);
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(menus()).toBe(0);
    await act(async () => { row().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); row().click(); });
    expect(onRow).toHaveBeenCalledOnce();
  });

  it("does not open a second one from the menu of a button in the row", async () => {
    const songs = async () => [song];
    await act(async () => root.render(
      <SongContextMenu songs={songs} title="Refugee"><div data-row><SongMenu songs={songs} title="Refugee" /></div></SongContextMenu>,
    ));
    await act(async () => row().querySelector("button")!.click());
    expect(menus()).toBe(1);
    await hold(document.querySelector<HTMLElement>('[role="menu"]')!);
    expect(menus()).toBe(1);
  });

  it("stays with the song it was opened on, asked for once", async () => {
    const songs = vi.fn(async () => [song]);
    await render({ songs });
    await rightClick();
    await render({ songs: async () => [{ ...song, id: "s2" }] });
    await choose("Play next");
    expect(session.enqueue).toHaveBeenCalledWith([song], true);
    expect(songs).toHaveBeenCalledOnce();
  });

  it("asks again when the song could not be loaded", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const songs = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue([song]);
    await render({ songs });
    await rightClick();
    for (const name of ["Rate 5 stars", "Favorite", "View album"]) expect(item(name)!.getAttribute("aria-disabled")).toBe("true");
    await choose("Play next");
    expect(session.enqueue).toHaveBeenCalledWith([song], true);
  });

  it("has no stars for an album, and leads from its page only to the artist", async () => {
    await render({ kind: "album", here: true });
    await rightClick();
    expect(item("Play next")).toBeDefined();
    expect(item("View artist")!.textContent).toBe("View artistTP");
    for (const name of ["Rate 5 stars", "Favorite", "View album"]) expect(item(name)).toBeUndefined();
  });

  it("asks for an artist's songs only when one of them is wanted", async () => {
    const songs = vi.fn(async () => [song]);
    await render({ ...artistMenu("AC/DC"), songs });
    await rightClick();
    expect(songs).not.toHaveBeenCalled();
    expect(item("View artist")!.getAttribute("href")).toBe("/library/AC%2FDC");
    await choose("Shuffle");
    expect(session.playSongs).toHaveBeenCalledWith([song], { shuffle: true });
  });

  it("plays nothing when there is nothing in it", async () => {
    const shown = vi.spyOn(toast, "error").mockReturnValue("");
    await render({ kind: "playlist", songs: async () => [] });
    await rightClick();
    await choose("Play");
    expect(session.playSongs).not.toHaveBeenCalled();
    expect(shown).toHaveBeenCalled();
  });

  it("holds the page still under a finger on a phone, until it closes", async () => {
    onPhone.matches = true;
    await render();
    const page = row().parentElement!;
    page.style.overflow = "auto";
    await hold(row());
    expect(menus()).toBe(1);
    expect(page.style.overflow).toBe("hidden");
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(page.style.overflow).toBe("auto");
  });

  it("closes at the browser's Back, before anything under it", async () => {
    const watcher = { onclose: () => {}, destroy: vi.fn() };
    vi.stubGlobal("CloseWatcher", vi.fn(function () { return watcher; }));
    await render();
    await rightClick();
    await act(async () => watcher.onclose());
    expect(menus()).toBe(0);
    expect(watcher.destroy).toHaveBeenCalled();
  });
});

describe("songsOf", () => {
  it("finds a file's song by its path, wherever preamp has the library", async () => {
    const other = { ...song, id: "s2", path: "/music/TP/Torpedoes/02.mp3" };
    api.findAlbum.mockResolvedValue({ song: [{ ...song, path: "/music/TP/Torpedoes/01.mp3" }, other] });
    expect(await songsOf("TP", "Torpedoes", "TP/Torpedoes/02.mp3")()).toEqual([other]);
    await expect(songsOf("TP", "Torpedoes", "TP/Torpedoes/2.mp3")()).rejects.toThrow("not indexed yet");
  });
});
