import { create } from "zustand";
import { ALBUM_PAGE, reverbApi } from "@/lib/reverb-api";
import type { AlbumSummary } from "@/types/api";

export const PAGE_SIZE = 60;

export type AlbumSort = "newest" | "alphabeticalByArtist";
export type LibraryView = AlbumSort | "artists" | "playlists";

interface AlbumList {
  albums: AlbumSummary[];
  done: boolean;
  loading: boolean;
  error: string | null;
}

export const EMPTY_LIST: AlbumList = { albums: [], done: false, loading: false, error: null };

// Held outside the page so going back from an album restores what you were looking at
interface LibraryStore {
  view: LibraryView;
  query: string;
  artistFilter: string;
  scrollTop: number;
  /** The search field is to have the focus once it is there. */
  searchWanted: boolean;
  lists: Partial<Record<AlbumSort, AlbumList>>;
  setView: (view: LibraryView) => void;
  setQuery: (query: string) => void;
  setArtistFilter: (artistFilter: string) => void;
  setScrollTop: (scrollTop: number) => void;
  wantSearch: (searchWanted: boolean) => void;
  loadMore: (sort: AlbumSort) => Promise<void>;
  /** Reload what is already shown, so edits and scans appear without losing your place. */
  refresh: (sort: AlbumSort) => Promise<void>;
}

export const useLibraryStore = create<LibraryStore>((set, get) => {
  const load = async (sort: AlbumSort, size: number, offset: number) => {
    const current = get().lists[sort] ?? EMPTY_LIST;
    if (current.loading) return;
    const put = (list: AlbumList) => set((s) => ({ lists: { ...s.lists, [sort]: list } }));
    put({ ...current, loading: true, error: null });
    try {
      const page = await reverbApi.getAlbumList(sort, size, offset);
      put({
        albums: [...current.albums.slice(0, offset), ...page],
        done: page.length < size,
        loading: false,
        error: null,
      });
    } catch (e) {
      put({ ...current, loading: false, error: e instanceof Error ? e.message : "Failed to load albums" });
    }
  };

  return {
    view: "newest",
    query: "",
    artistFilter: "",
    scrollTop: 0,
    searchWanted: false,
    lists: {},
    setView: (view) => set({ view }),
    setQuery: (query) => set({ query }),
    setArtistFilter: (artistFilter) => set({ artistFilter }),
    setScrollTop: (scrollTop) => set({ scrollTop }),
    wantSearch: (searchWanted) => set({ searchWanted }),
    loadMore: (sort) => load(sort, PAGE_SIZE, get().lists[sort]?.albums.length ?? 0),
    refresh: (sort) => {
      const shown = get().lists[sort]?.albums.length ?? 0;
      return load(sort, Math.min(Math.max(shown, PAGE_SIZE), ALBUM_PAGE), 0);
    },
  };
});
