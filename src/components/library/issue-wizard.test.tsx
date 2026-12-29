// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { TrackLyrics } from "@/lib/ingest/types";

const album = (name: string) => ({ name, artist: "TP", year: 1979, genre: "Rock", song_count: 3 });
const found: Record<string, TrackLyrics | Error> = {
  "TP/B/1.mp3": { state: "synced", text: "[00:01.00] One" },
  "TP/B/2.mp3": { state: "plain", text: "Two" },
  "TP/B/3.mp3": new Error("503"),
};
const writeLyrics = vi.hoisted(() => vi.fn(async (file: string, text: string) => { void file; void text; }));
const lyricsAt = vi.hoisted(() => vi.fn());
vi.mock("@/lib/fetch-all-issues", () => ({ fetchAllIssues: async () => [album("A"), album("B")] }));
vi.mock("@/lib/album-files", () => ({
  albumCoverDir: vi.fn(),
  albumFiles: async (_: string, name: string) => (name === "B" ? [...Object.keys(found), "TP/B/4.flac"] : []),
}));
vi.mock("@/lib/library-api", () => ({
  writeLyrics,
  lyricsAt,
  findLyrics: async (file: string) => {
    const lyrics = found[file];
    if (lyrics instanceof Error) throw lyrics;
    return { title: `Song ${file.at(-5)}`, lyrics };
  },
}));

import { IssueWizard } from "./issue-wizard";

let root: Root;
const onComplete = vi.fn();
const onOpenChange = vi.fn();
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(name))!;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(console, "error").mockImplementation(() => {});
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(
    <IssueWizard issueType="albums_missing_lyrics" startAt="TP/B" open onOpenChange={onOpenChange} onComplete={onComplete} />,
  ));
  await vi.waitFor(() => expect(document.body.textContent).toContain("Lyrics lookup failed"));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("finding lyrics for an album", () => {
  it("opens at the chosen album and shows what was found before writing", () => {
    const text = document.body.textContent!;
    expect(text).toContain("2 of 2");
    expect(text).toContain("[00:01.00] One");
    expect(text).toContain("Lyrics without timing");
    expect(text).not.toContain("4.flac");
    expect(writeLyrics).not.toHaveBeenCalled();
  });

  it("takes a song's lyrics from a link, saying which recording they are of", async () => {
    const field = () => document.querySelector<HTMLInputElement>('[aria-label="LRCLIB link for 3.mp3"]')!;
    const load = async (link: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), link);
        field().dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => button("Load").click());
    };
    await act(async () => document.querySelector<HTMLElement>('[aria-label="Use a link for 3.mp3"]')!.click());
    lyricsAt.mockRejectedValueOnce(new Error("Not a link to a track on LRCLIB"));
    await load("nope");
    expect(document.querySelector('[role="alert"]')!.textContent).toBe("Not a link to a track on LRCLIB");
    expect(field().value).toBe("nope");

    lyricsAt.mockResolvedValueOnce({
      lyrics: { state: "synced", text: "[00:03.00] Three", title: "Third", artist: "TP", sec: 245 }, fileSec: 200,
    });
    await load("https://lrclib.net/tracks/3");
    expect(lyricsAt).toHaveBeenLastCalledWith("TP/B/3.mp3", "https://lrclib.net/tracks/3");
    expect(document.body.textContent).toContain("From Third by TP. It lasts 4:05 and your file 3:20");
    await act(async () => button("Save & Next").click());
    expect(writeLyrics.mock.calls).toContainEqual(["TP/B/3.mp3", "[00:03.00] Three"]);
  });

  it("writes only what is still ticked", async () => {
    await act(async () => document.querySelector<HTMLElement>('[aria-label="Save lyrics for Song 2"]')!.click());
    await act(async () => button("Save & Next").click());
    expect(writeLyrics.mock.calls).toEqual([["TP/B/1.mp3", "[00:01.00] One"]]);
    expect(onComplete).toHaveBeenCalledOnce();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
