// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { SongID3 } from "@/types/api";

const session = vi.hoisted(() => ({
  state: { annotations: {} as Record<string, { rating?: number; starred?: boolean }> },
  dispatch: vi.fn(),
  enqueue: vi.fn(() => false),
  playSongs: vi.fn(),
}));
const api = vi.hoisted(() => ({
  star: vi.fn(async () => {}), unstar: vi.fn(async () => {}), setRating: vi.fn(async () => {}),
}));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => session }));
vi.mock("@/lib/reverb-api", () => ({ reverbApi: api }));

import { SongContextMenu } from "./song-menu";

const song = { id: "s1", title: "Refugee", albumId: "a1", artist: "TP", path: "TP/Torpedoes/01.mp3", userRating: 3 } as SongID3;
const onRow = vi.fn();
let root: Root;

const row = () => document.querySelector<HTMLElement>("[data-row]")!;
const item = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) => (i.getAttribute("aria-label") ?? i.textContent) === name);
const render = (more: Partial<React.ComponentProps<typeof SongContextMenu>> = {}) =>
  act(async () => root.render(
    <SongContextMenu songs={async () => [song]} title="Refugee" {...more}>
      <button data-row onClick={onRow}>Refugee</button>
    </SongContextMenu>,
  ));
const rightClick = () =>
  act(async () => { row().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
const choose = (name: string) => act(async () => item(name)!.click());

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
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

  it("plays only the song, or what its list says", async () => {
    await render();
    await rightClick();
    await choose("Play");
    expect(session.playSongs).toHaveBeenCalledWith([song]);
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

  it("has no stars for an album, and no links on the album's page", async () => {
    await render({ album: true, onAlbumPage: true });
    await rightClick();
    expect(item("Play next")).toBeDefined();
    for (const name of ["Rate 5 stars", "Add to favorites", "View album"]) expect(item(name)).toBeUndefined();
  });
});
