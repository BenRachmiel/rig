// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, Suspense } from "react";
import { createRoot, type Root } from "react-dom/client";
import { reverbApi } from "@/lib/reverb-api";
import type { Playlist, SongID3 } from "@/types/api";
import PlaylistPage from "./page";

const playSongs = vi.fn();
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => ({ playSongs }) }));
vi.mock("@/hooks/use-me", () => ({ useMe: () => ({ username: "alice" }) }));

const songs = ["1", "2", "3"].map((id) => ({ id, title: `Song ${id}`, artist: "A", duration: 60, coverArt: id })) as SongID3[];
const playlist = (owner: string): Playlist => ({ id: "p", name: "Mix", owner, songCount: 3, duration: 180, entry: songs });
let container: HTMLDivElement;
let root: Root;

const open = async (owner = "alice") => {
  vi.spyOn(reverbApi, "getPlaylist").mockResolvedValue(playlist(owner));
  const params = Promise.resolve({ id: "p" });
  await act(async () => root.render(<Suspense><PlaylistPage params={params} /></Suspense>));
};
const button = (label: string) => container.querySelector<HTMLElement>(`[aria-label="${label}"]`);

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.clearAllMocks();
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("plays from the row chosen", async () => {
  await open();
  act(() => container.querySelectorAll<HTMLElement>("li > button:first-child")[1].click());
  expect(playSongs).toHaveBeenCalledExactlyOnceWith(songs, { startIndex: 1 });
});

it("saves changes one after the other, and takes back one that fails", async () => {
  let finish!: () => void;
  const save = vi.spyOn(reverbApi, "setPlaylistSongs").mockReturnValueOnce(new Promise((r) => { finish = r; }));
  await open();
  await act(async () => button("Remove Song 1 from Mix")!.click());
  await act(async () => button("Remove Song 2 from Mix")!.click());
  expect(save.mock.calls).toEqual([["p", ["2", "3"]]]);
  save.mockRejectedValueOnce(new Error("down"));
  await act(async () => finish());
  expect(save.mock.calls[1]).toEqual(["p", ["3"]]);
  expect(toastError).toHaveBeenCalled();
  expect(container.querySelectorAll("li")).toHaveLength(2);
});

it("offers no changes to someone else's playlist", async () => {
  await open("bob");
  expect(container.textContent).toContain("Playlist by bob");
  expect(button("Delete")).toBeNull();
  expect(button("Remove Song 1 from Mix")).toBeNull();
});
