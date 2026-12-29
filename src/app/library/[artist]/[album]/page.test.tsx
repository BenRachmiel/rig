// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";

const { writeTags, retagAndMove, stored } = vi.hoisted(() => ({
  writeTags: vi.fn<(file: string, tags: Record<string, unknown>) => Promise<void>>(),
  retagAndMove: vi.fn(),
  stored: { title: "One", artist: "A", genre: "Rock", year: 1979, track: 1 } as Record<string, unknown>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/contexts/reverb-session-context", () => ({
  useReverbSession: () => ({ loadAlbum: vi.fn(), pending: null }),
  sameAlbum: () => false,
}));
vi.mock("@/components/library/album-hero", () => ({
  AlbumHero: (p: { onToggleEdit: () => void; onStartRename: () => void }) => (
    <><button onClick={p.onToggleEdit}>Edit</button><button onClick={p.onStartRename}>Rename artist</button></>
  ),
}));
vi.mock("@/lib/browse-tracks", () => ({ browseTracks: async () => ["A/X/1.mp3"] }));
vi.mock("@/lib/library-api", () => ({
  browse: async () => ({ entries: [{ name: "1.mp3", type: "file", path: "A/X/1.mp3" }] }),
  readTags: async () => ({ ...stored }),
  writeTags,
  retagAndMove,
}));

import AlbumPage from "./page";

let root: Root;
const labelled = (label: string) => document.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;
const type = (label: string, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(labelled(label), value);
  labelled(label).dispatchEvent(new Event("input", { bubbles: true }));
});

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  Object.assign(stored, { title: "One", genre: "Rock" });
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<AlbumPage params={Promise.resolve({ artist: "A", album: "X" })} />));
  await act(async () => button("Edit").click());
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("unsaved edits", () => {
  it("keeps what was typed while a save was running", async () => {
    let written!: () => void;
    writeTags.mockImplementationOnce((_, tags) => new Promise((r) => { written = () => { Object.assign(stored, tags); r(); }; }));
    await type("Title of One", "Uno");
    await act(async () => labelled("Save Uno").click());
    await type("Genre of Uno", "Pop");
    await act(async () => written());

    expect(writeTags.mock.calls).toEqual([["A/X/1.mp3", { title: "Uno" }]]);
    expect(labelled("Genre of Uno").value).toBe("Pop");
    writeTags.mockResolvedValueOnce();
    await act(async () => labelled("Save Uno").click());
    expect(writeTags).toHaveBeenLastCalledWith("A/X/1.mp3", { genre: "Pop" });
  });

  it("are not lost to an artist rename, which reloads the album", async () => {
    const error = vi.spyOn(toast, "error");
    await type("Title of One", "Uno");
    await act(async () => button("Rename artist").click());
    await type("New artist name", "B");
    await act(async () => button("Rename").click());
    expect(error).toHaveBeenCalledWith("Save or discard your edits first");
    expect(document.body.textContent).not.toContain("The whole album folder moves");
    expect(labelled("Title of Uno").value).toBe("Uno");
  });
});
