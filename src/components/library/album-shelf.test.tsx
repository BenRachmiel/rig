// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ShelfAlbum } from "@/lib/artist-albums";

const loadAlbum = vi.hoisted(() => vi.fn());
const getAlbum = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/reverb-session-context", () => ({
  useReverbSession: () => ({ loadAlbum, state: { phase: "idle" }, pending: null }),
  sameAlbum: () => false,
  isAlbumOn: () => false,
}));
vi.mock("@/lib/reverb-api", () => ({ reverbApi: { getAlbum } }));

import { AlbumShelf } from "./album-shelf";
import { AlbumPanel } from "./album-panel";

const indexed = { id: "1", name: "Who? Me", artist: "TP", year: 2001, songCount: 2, duration: 200 };
const albums = [
  { name: "Who Me", href: "/library/TP/Who%20Me", coverSrc: "/a.jpg", indexed },
  { name: "Bare", href: "/library/TP/Bare", coverSrc: "/b.jpg" },
] as ShelfAlbum[];

let root: Root;
const render = (node: React.ReactNode) => act(async () => root.render(node));
const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const click = (el: HTMLElement, init: MouseEventInit = {}) => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
  act(() => void el.dispatchEvent(event));
  return event;
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.scrollIntoView = vi.fn();
  getAlbum.mockResolvedValue({ song: [{ id: "s1", title: "One", track: 1, duration: 100 }, { id: "s2", title: "Two", track: 2, duration: 100 }] });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("AlbumShelf", () => {
  it("plays from the cover by preamp's names, only for indexed albums", async () => {
    const onOpen = vi.fn();
    await render(<AlbumShelf title="Albums" albums={albums} onOpen={onOpen} />);
    click(find('[aria-label="Play Who Me"]'));
    expect(loadAlbum).toHaveBeenCalledWith("TP", "Who? Me");
    expect(onOpen).not.toHaveBeenCalled();
    expect(document.querySelector('[aria-label="Play Bare"]')).toBeNull();
  });

  it("opens in place on a plain click, and leaves a modified one to the link", async () => {
    const onOpen = vi.fn();
    await render(<AlbumShelf title="Albums" albums={albums} onOpen={onOpen} />);
    expect(click(find('a[href="/library/TP/Bare"]'), { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(onOpen).not.toHaveBeenCalled();
    expect(click(find('a[href="/library/TP/Bare"]')).defaultPrevented).toBe(true);
    expect(onOpen).toHaveBeenCalledWith(albums[1]);
  });
});

describe("AlbumPanel", () => {
  it("lists the tracks and plays from the one clicked", async () => {
    await render(<AlbumPanel album={albums[0]} onClose={() => {}} />);
    click([...document.querySelectorAll("li > button:first-child")][1] as HTMLElement);
    expect(loadAlbum).toHaveBeenCalledWith("TP", "Who? Me", 1);
  });

  it("says why an unindexed album has no tracks", async () => {
    await render(<AlbumPanel album={albums[1]} onClose={() => {}} />);
    expect(document.body.textContent).toContain("Not indexed yet");
    expect(getAlbum).not.toHaveBeenCalled();
  });
});
