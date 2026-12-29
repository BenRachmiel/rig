// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, Suspense } from "react";
import { createRoot, type Root } from "react-dom/client";
import { reverbApi } from "@/lib/reverb-api";
import { useNavStore } from "@/stores/nav-store";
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

const shown = () => [...container.querySelectorAll("li")].map((li) => li.textContent?.match(/Song \d/)?.[0]);

/** What preamp holds, saved to only when `answer` settles. */
const server = () => {
  let held = songs;
  const pending: { resolve: () => void; reject: (e: Error) => void }[] = [];
  vi.spyOn(reverbApi, "getPlaylist").mockImplementation(async () => ({ ...playlist("alice"), entry: held }));
  const save = vi.spyOn(reverbApi, "setPlaylistSongs").mockImplementation((_, ids) =>
    new Promise((resolve, reject) => pending.push({ resolve: () => { held = ids.map((id) => songs.find((s) => s.id === id)!); resolve(); }, reject })),
  );
  return { save, pending, add: (song: SongID3) => { held = [...held, song]; } };
};

it("saves one change at a time and only the latest of those waiting", async () => {
  await open();
  const { save, pending } = server();
  for (const n of [1, 2, 3]) await act(async () => button(`Remove Song ${n} from Mix`)!.click());
  await act(async () => pending[0].resolve());
  await act(async () => pending[1].resolve());
  expect(save.mock.calls).toEqual([["p", ["2", "3"]], ["p", []]]);
  expect(toastError).not.toHaveBeenCalled();
});

it("goes back to what was last saved when a save fails", async () => {
  await open();
  const { pending } = server();
  await act(async () => button("Remove Song 1 from Mix")!.click());
  await act(async () => button("Remove Song 2 from Mix")!.click());
  await act(async () => pending[0].reject(new Error("down")));
  expect(toastError).toHaveBeenCalled();
  expect(shown()).toEqual(["Song 1", "Song 2", "Song 3"]);
  expect(pending).toHaveLength(1);
});

it("does not undo what was added elsewhere", async () => {
  await open();
  const { save, add } = server();
  add({ ...songs[0], id: "4", title: "Song 4" });
  await act(async () => button("Remove Song 1 from Mix")!.click());
  expect(save).not.toHaveBeenCalled();
  expect(shown()).toEqual(["Song 1", "Song 2", "Song 3", "Song 4"]);
});

it("shows songs added to it from a menu", async () => {
  await open();
  server().add({ ...songs[0], id: "4", title: "Song 4" });
  await act(async () => useNavStore.getState().playlistEdited());
  expect(shown()).toHaveLength(4);
});

it("offers no changes to someone else's playlist", async () => {
  await open("bob");
  expect(container.textContent).toContain("Playlist by bob");
  expect(button("Delete")).toBeNull();
  expect(button("Remove Song 1 from Mix")).toBeNull();
});
