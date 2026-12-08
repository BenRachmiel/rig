import { describe, it, expect, vi, beforeEach } from "vitest";
import { useLibraryStore, PAGE_SIZE } from "./library-store";
import { reverbApi } from "@/lib/reverb-api";
import type { AlbumSummary } from "@/types/api";

const albums = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: String(from + i) }) as AlbumSummary);

const initial = useLibraryStore.getState();
const list = () => useLibraryStore.getState().lists.newest!;
// reverbApi is the system boundary here
const getAlbumList = vi.spyOn(reverbApi, "getAlbumList");

beforeEach(() => {
  useLibraryStore.setState(initial, true);
  getAlbumList.mockReset();
});

describe("library store", () => {
  it("appends pages and stops after a short one", async () => {
    getAlbumList.mockResolvedValueOnce(albums(0, PAGE_SIZE)).mockResolvedValueOnce(albums(PAGE_SIZE, 3));
    await useLibraryStore.getState().loadMore("newest");
    expect(list().done).toBe(false);
    await useLibraryStore.getState().loadMore("newest");
    expect(getAlbumList).toHaveBeenLastCalledWith("newest", PAGE_SIZE, PAGE_SIZE);
    expect(list().albums).toHaveLength(PAGE_SIZE + 3);
    expect(list().done).toBe(true);
  });

  it("refresh replaces everything shown rather than appending", async () => {
    useLibraryStore.setState({
      lists: { newest: { albums: albums(0, 90), done: false, loading: false, error: null } },
    });
    getAlbumList.mockResolvedValueOnce(albums(100, 90));
    await useLibraryStore.getState().refresh("newest");
    expect(getAlbumList).toHaveBeenCalledWith("newest", 90, 0);
    expect(list().albums.map((a) => a.id)).toEqual(albums(100, 90).map((a) => a.id));
  });

  it("does not start a second load while one is running", async () => {
    getAlbumList.mockResolvedValue(albums(0, 1));
    await Promise.all([
      useLibraryStore.getState().loadMore("newest"),
      useLibraryStore.getState().loadMore("newest"),
    ]);
    expect(getAlbumList).toHaveBeenCalledTimes(1);
  });

  it("keeps what was shown and records the error when a load fails", async () => {
    getAlbumList.mockResolvedValueOnce(albums(0, PAGE_SIZE)).mockRejectedValueOnce(new Error("502"));
    await useLibraryStore.getState().loadMore("newest");
    await useLibraryStore.getState().loadMore("newest");
    expect(list()).toMatchObject({ error: "502", loading: false });
    expect(list().albums).toHaveLength(PAGE_SIZE);
  });
});
