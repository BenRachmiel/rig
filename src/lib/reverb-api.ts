import type { SongID3, AlbumSummary, AlbumWithSongsID3, SubsonicResponse, StructuredLyric } from "@/types/api";

import { trackRequest } from "@/stores/net-store";

const API = "/api/reverb";

/** preamp reports its own errors as HTTP 200 with a failed status in the body. */
async function read<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const data = await res.json();
  const body = data?.["subsonic-response"];
  if (body?.status === "failed") throw new Error(body.error?.message ?? "Request failed");
  return data;
}

const json = async <T>(path: string): Promise<T> => read<T>(await trackRequest(fetch(`${API}${path}`)));

/** For calls whose only answer is success or failure; not counted as loading activity. */
const send = async (path: string): Promise<void> => {
  await read(await fetch(`${API}${path}`));
};

interface Named {
  id: string;
  name: string;
}

/** preamp's names are unique only case-sensitively, so an exact match wins. */
function byName(items: Named[], name: string): Named | undefined {
  const lower = name.toLowerCase();
  return items.find((i) => i.name === name) ?? items.find((i) => i.name.toLowerCase() === lower);
}

export const reverbApi = {
  getRandomSongs: async (count = 20): Promise<SongID3[]> => {
    const data = await json<SubsonicResponse<{ randomSongs: { song: SongID3[] } }>>(
      `/getRandomSongs?size=${count}`,
    );
    const songs = data["subsonic-response"].randomSongs.song ?? [];
    return songs.filter((s) => s.duration > 45);
  },

  getAlbum: async (id: string): Promise<AlbumWithSongsID3> => {
    const data = await json<SubsonicResponse<{ album: AlbumWithSongsID3 }>>(
      `/getAlbum?id=${encodeURIComponent(id)}`,
    );
    return data["subsonic-response"].album;
  },

  getAlbumList: async (
    type: "newest" | "alphabeticalByArtist" | "random",
    size: number,
    offset = 0,
  ): Promise<AlbumSummary[]> => {
    const data = await json<SubsonicResponse<{ albumList2?: { album?: AlbumSummary[] } }>>(
      `/getAlbumList2?type=${type}&size=${size}&offset=${offset}`,
    );
    return data["subsonic-response"].albumList2?.album ?? [];
  },

  streamUrl: (id: string, startTime?: number, duration?: number): string => {
    let url = `${API}/stream?id=${encodeURIComponent(id)}`;
    if (startTime !== undefined && duration !== undefined) {
      url += `&startTime=${startTime}&duration=${duration}`;
    }
    return url;
  },

  coverArtUrl: (id: string, size = 256): string =>
    `${API}/getCoverArt?id=${encodeURIComponent(id)}&size=${size}`,

  getLyrics: async (songId: string): Promise<StructuredLyric[]> => {
    const data = await json<SubsonicResponse<{ lyricsList?: { structuredLyrics?: StructuredLyric[] } }>>(
      `/getLyricsBySongId?id=${encodeURIComponent(songId)}`,
    );
    return data["subsonic-response"].lyricsList?.structuredLyrics ?? [];
  },

  /** Record a completed listen; preamp forwards it to ListenBrainz when configured. */
  scrobble: async (songId: string, playedAtMs: number): Promise<void> => {
    await send(`/scrobble?id=${encodeURIComponent(songId)}&time=${playedAtMs}&submission=true`);
  },

  star: async (songId: string): Promise<void> => {
    await send(`/star?id=${encodeURIComponent(songId)}`);
  },

  unstar: async (songId: string): Promise<void> => {
    await send(`/unstar?id=${encodeURIComponent(songId)}`);
  },

  setRating: async (songId: string, rating: number): Promise<void> => {
    await send(`/setRating?id=${encodeURIComponent(songId)}&rating=${rating}`);
  },

  getStarred: async (): Promise<SongID3[]> => {
    const data = await json<SubsonicResponse<{ starred2?: { song?: SongID3[] } }>>(
      `/getStarred2`,
    );
    return data["subsonic-response"].starred2?.song ?? [];
  },

  /** The standard Subsonic way to an album: browse from artist to album, then fetch by id. */
  findAlbum: async (artist: string, album: string): Promise<AlbumWithSongsID3 | null> => {
    const { "subsonic-response": library } = await json<SubsonicResponse<{ artists: { index?: { artist: Named[] }[] } }>>(
      `/getArtists`,
    );
    const foundArtist = byName((library.artists.index ?? []).flatMap((i) => i.artist), artist);
    if (!foundArtist) return null;

    const { "subsonic-response": discography } = await json<SubsonicResponse<{ artist: { album?: Named[] } }>>(
      `/getArtist?id=${encodeURIComponent(foundArtist.id)}`,
    );
    const foundAlbum = byName(discography.artist.album ?? [], album);
    return foundAlbum ? reverbApi.getAlbum(foundAlbum.id) : null;
  },
};
