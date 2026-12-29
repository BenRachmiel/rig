// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ShelfAlbum } from "@/lib/artist-albums";
import ArtistPage from "./page";

const listeners = new Set<() => void>();
vi.mock("next/navigation", () => ({
  useSearchParams: () => {
    const search = useSyncExternalStore(
      (on) => (listeners.add(on), () => listeners.delete(on)),
      () => window.location.search,
    );
    return new URLSearchParams(search);
  },
}));
const phone = vi.hoisted(() => ({ is: false }));
vi.mock("@/hooks/use-media-query", () => ({ PHONE_QUERY: "", useMediaQuery: () => phone.is }));
const album = (name: string): ShelfAlbum => ({ name, href: `/library/Art/${name}`, coverSrc: "" });
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => ({ loadAlbum: () => {}, state: { phase: "idle" }, pending: null }), sameAlbum: () => false }));
vi.mock("@/hooks/use-connections", () => ({ useSimilar: () => undefined, useConnections: () => undefined }));
vi.mock("@/components/library/connections", () => ({ Connections: () => null }));
vi.mock("@/components/library/your-listening", () => ({ YourListening: () => null }));
vi.mock("@/lib/my-plays", () => ({ loadPlays: async () => new Map(), playsOf: () => 0 }));
vi.mock("@/lib/artist-albums", () => ({ loadTracks: async () => [], loadArtist: async () => ({ folder: "Art", albums: [album("One"), album("Two")] }) }));
vi.mock("@/components/library/album-shelf", () => ({
  AlbumShelf: ({ albums, onOpen }: { albums: ShelfAlbum[]; onOpen?: (a: ShelfAlbum) => void }) =>
    albums.map((a) => <button key={a.name} disabled={!onOpen} onClick={() => onOpen?.(a)}>{a.name}</button>),
}));
vi.mock("@/components/library/album-panel", () => ({ AlbumPanel: ({ album }: { album: ShelfAlbum }) => <p>open: {album.name}</p> }));
vi.mock("@/components/library/about", () => ({ About: () => null }));
vi.mock("@/components/library/cover-wash", () => ({ CoverWash: () => null }));
vi.mock("@/components/library/artist-photo", () => ({ ArtistPhoto: () => null }));

let root: Root;
const load = () => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  return act(async () => root.render(<ArtistPage params={Promise.resolve({ artist: "Art" })} />));
};
const original = { push: window.history.pushState, replace: window.history.replaceState };
const click = (name: string) =>
  act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!.click());

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // As Next patches them: state carrying its mark is taken for its own, and the router is not told
  for (const [name, fn] of [["pushState", original.push], ["replaceState", original.replace]] as const) {
    window.history[name] = (data, unused, url) => {
      fn.call(window.history, { ...data, __NA: true }, unused, url);
      if (!data?.__NA) listeners.forEach((on) => on());
    };
  }
  original.replace.call(window.history, { __NA: true }, "", "/library/Art");
  phone.is = false;
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  Object.assign(window.history, { pushState: original.push, replaceState: original.replace });
  vi.unstubAllGlobals();
});

describe("opening albums on the artist page", () => {
  it("leaves covers to their links on a phone, even at an address with an open album", async () => {
    phone.is = true;
    original.replace.call(window.history, { __NA: true }, "", "/library/Art?album=One");
    await load();
    expect(document.querySelectorAll("button:disabled")).toHaveLength(2);
    expect(document.body.textContent).not.toContain("open:");
  });

  it("switches from one open album to another", async () => {
    await load();
    await click("One");
    expect(document.body.textContent).toContain("open: One");
    await click("Two");
    expect(document.body.textContent).toContain("open: Two");
  });
});
