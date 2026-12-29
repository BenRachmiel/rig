import type { SongID3, AlbumSummary, ArtistSummary, AlbumWithSongsID3, Playlist, PlaylistSummary, SubsonicResponse, StructuredLyric } from "@/types/api";

import { photosByName } from "@/lib/artist-photos";
import { byName } from "@/lib/folder-name";
import { readJson } from "@/lib/read-json";
import { trackRequest } from "@/stores/net-store";

/** The most albums getAlbumList2 gives at once. */
export const ALBUM_PAGE = 500;

const API = "/api/reverb";

const json = async <T>(path: string): Promise<T> => readJson<T>(await trackRequest(fetch(`${API}${path}`)));

/** For calls whose only answer is success or failure; not counted as loading activity. */
const send = async (path: string): Promise<void> => {
  await readJson(await fetch(`${API}${path}`));
};

/** `send`, for a list of songs too long for a URL. */
const post = async (path: string, fields: string[][]): Promise<void> => {
  await readJson(await fetch(`${API}${path}`, { method: "POST", body: new URLSearchParams(fields) }));
};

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
    type: "newest" | "recent" | "alphabeticalByArtist",
    size: number,
    offset = 0,
  ): Promise<AlbumSummary[]> => {
    const data = await json<SubsonicResponse<{ albumList2?: { album?: AlbumSummary[] } }>>(
      `/getAlbumList2?type=${type}&size=${size}&offset=${offset}`,
    );
    return data["subsonic-response"].albumList2?.album ?? [];
  },

  getAlbumsByYear: async (fromYear: number, toYear: number, size: number): Promise<AlbumSummary[]> => {
    const data = await json<SubsonicResponse<{ albumList2?: { album?: AlbumSummary[] } }>>(
      `/getAlbumList2?type=byYear&fromYear=${fromYear}&toYear=${toYear}&size=${size}`,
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

  /** Favorite songs, the latest first. */
  getFavorites: async (): Promise<SongID3[]> => {
    const data = await json<SubsonicResponse<{ starred2: { song?: SongID3[] } }>>("/getStarred2");
    return data["subsonic-response"].starred2.song ?? [];
  },

  getPlaylists: async (): Promise<PlaylistSummary[]> => {
    const data = await json<SubsonicResponse<{ playlists: { playlist?: PlaylistSummary[] } }>>("/getPlaylists");
    return data["subsonic-response"].playlists.playlist ?? [];
  },

  getPlaylist: async (id: string): Promise<Playlist> => {
    const data = await json<SubsonicResponse<{ playlist: Playlist }>>(`/getPlaylist?id=${encodeURIComponent(id)}`);
    return data["subsonic-response"].playlist;
  },

  createPlaylist: (name: string, songIds: string[] = []): Promise<void> =>
    post("/createPlaylist", [["name", name], ...songIds.map((id) => ["songId", id])]),

  addToPlaylist: (id: string, songIds: string[]): Promise<void> =>
    post("/updatePlaylist", [["playlistId", id], ...songIds.map((s) => ["songIdToAdd", s])]),

  /** Replace what is in a playlist. */
  setPlaylistSongs: (id: string, songIds: string[]): Promise<void> =>
    post("/createPlaylist", [["playlistId", id], ...songIds.map((s) => ["songId", s])]),

  renamePlaylist: (id: string, name: string): Promise<void> => post("/updatePlaylist", [["playlistId", id], ["name", name]]),

  deletePlaylist: (id: string): Promise<void> => post("/deletePlaylist", [["id", id]]),

  setRating: async (songId: string, rating: number): Promise<void> => {
    await send(`/setRating?id=${encodeURIComponent(songId)}&rating=${rating}`);
  },

  getArtists: async (): Promise<ArtistSummary[]> => {
    const data = await json<SubsonicResponse<{ artists: { index?: { artist: ArtistSummary[] }[] } }>>(`/getArtists`);
    return (data["subsonic-response"].artists.index ?? []).flatMap((i) => i.artist);
  },

  /** Artist name, and the folder named after it -> the id of their photo. */
  artistPhotos: async (): Promise<Map<string, string>> => photosByName(await reverbApi.getArtists()),

  getArtist: async (id: string): Promise<ArtistSummary & { album?: AlbumSummary[] }> => {
    const data = await json<SubsonicResponse<{ artist: ArtistSummary & { album?: AlbumSummary[] } }>>(
      `/getArtist?id=${encodeURIComponent(id)}`,
    );
    return data["subsonic-response"].artist;
  },

  /** An artist and their albums, by name or folder name; null when preamp has no such artist. */
  findArtist: async (name: string): Promise<(ArtistSummary & { album?: AlbumSummary[] }) | null> => {
    const found = byName(await reverbApi.getArtists(), name);
    return found ? reverbApi.getArtist(found.id) : null;
  },

  findAlbum: async (artist: string, album: string): Promise<AlbumWithSongsID3 | null> => {
    const found = byName((await reverbApi.findArtist(artist))?.album ?? [], album);
    return found ? reverbApi.getAlbum(found.id) : null;
  },
};
