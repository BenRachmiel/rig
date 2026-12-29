// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const { issues, held, writeTags, retagAndMove } = vi.hoisted(() => ({
  held: vi.fn(async (): Promise<object[]> => []),
  issues: { current: [] as object[] },
  writeTags: vi.fn(async (file: string, tags: object) => { void file; void tags; }),
  retagAndMove: vi.fn(async (moves: { to: string }[], tags: object) => { void moves; void tags; }),
}));
vi.mock("@/lib/fetch-all-issues", () => ({ fetchAllIssues: async () => issues.current }));
vi.mock("@/lib/album-files", () => ({ albumCoverDir: vi.fn(), albumFiles: async () => ["TP/A/1.mp3", "TP/A/2.mp3"] }));
vi.mock("@/lib/library-api", () => ({ writeTags, retagAndMove, musicbrainzLookup: held, releaseCoverUrl: (id: string) => `cover:${id}` }));

import { IssueWizard } from "./issue-wizard";

let root: Root;
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(name))!;
const field = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)!;
const type = (id: string, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(id), value);
  field(id).dispatchEvent(new Event("input", { bubbles: true }));
});
const save = () => act(async () => button("Save").click());

async function open(issueType: "albums_no_year" | "albums_missing_art" | "songs_unknown_artist", issue: object) {
  issues.current = [issue];
  await act(async () => root.render(
    <IssueWizard issueType={issueType} open onOpenChange={vi.fn()} onComplete={vi.fn()} existingArtists={["ABBA", "Abbath"]} />,
  ));
  // The dialog moves focus to itself a frame after opening, which would otherwise take it from a field mid-test
  await act(() => new Promise((r) => requestAnimationFrame(r)));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("an album's year and genre", () => {
  const album = { name: "A", artist: "TP", year: null, genre: "Rock", song_count: 2 };

  it("writes only what was changed, since the tracks can differ in the rest", async () => {
    await open("albums_no_year", album);
    expect(button("Save").disabled).toBe(true);
    await type("wizard-year", "1979");
    await save();
    expect(writeTags.mock.calls).toEqual([["TP/A/1.mp3", { year: 1979 }], ["TP/A/2.mp3", { year: 1979 }]]);
  });
});

describe("what was looked up ahead of time", () => {
  it("fills in what the album lacks and nothing else, and says so", async () => {
    held.mockResolvedValueOnce([{ id: "r", year: "1979", genre: "pop" }]);
    await open("albums_no_year", { name: "A", artist: "TP", year: null, genre: "Rock", song_count: 2 });
    expect(held).toHaveBeenCalledExactlyOnceWith("TP", "A", { held: true });
    expect([field("wizard-year").value, field("wizard-genre").value]).toEqual(["1979", "Rock"]);
    expect(document.body.textContent).toContain("Filled in from MusicBrainz");
  });

  it("offers a cover to save only once it has been on screen, and drops one that does not load", async () => {
    held.mockResolvedValue([{ id: "r", year: "", genre: "" }]);
    await open("albums_missing_art", { name: "A", artist: "TP", year: null, genre: "", song_count: 2 });
    const cover = () => document.querySelector<HTMLImageElement>('[alt="Cover preview"]');
    expect(cover()?.getAttribute("src")).toBe("cover:r");
    expect(button("Save").disabled).toBe(true);
    await act(async () => cover()!.dispatchEvent(new Event("load")));
    expect(button("Save").disabled).toBe(false);
    await act(async () => cover()!.dispatchEvent(new Event("error")));
    expect(cover()).toBeNull();
    expect(document.body.textContent).not.toContain("Filled in from MusicBrainz");
    held.mockResolvedValue([]);
  });
});

describe("the artist of unknown songs", () => {
  const song = { path: "Unknown/X/1.mp3", title: "One", artist: "Unknown", album: "X" };

  it("can be one the library does not have yet", async () => {
    await open("songs_unknown_artist", song);
    await type("wizard-artist", "New Band");
    expect(field("wizard-artist").value).toBe("New Band");
    await save();
    expect(retagAndMove).toHaveBeenCalledWith([expect.objectContaining({ to: "New Band/X/1.mp3" })], { artist: "New Band" });
  });

  it("can be picked from the suggestions, also from the keyboard", async () => {
    await open("songs_unknown_artist", song);
    act(() => field("wizard-artist").focus());
    await type("wizard-artist", "abb");
    act(() => button("Abbath").focus());
    await act(() => new Promise((r) => setTimeout(r, 200)));
    // Enter on a focused button is a click
    await act(async () => button("Abbath").click());
    expect(field("wizard-artist").value).toBe("Abbath");
    expect(button("ABBA")).toBeUndefined();
    await save();
    expect(retagAndMove.mock.calls[0][1]).toEqual({ artist: "Abbath" });
  });
});
