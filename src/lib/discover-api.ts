import { trackRequest } from "@/stores/net-store";
import type { RefreshStatus } from "@/lib/discover/service";
import type { TopAlbum } from "@/lib/discover/listenbrainz";
import type { ArtistCandidate } from "@/lib/discover/artist-search";
import type { DismissedItem } from "@/lib/discover/overview";
import type { Suggestion } from "@/lib/discover/suggest";
import type { Recommendations } from "@/lib/discover/recommend";

const API = "/api/discover";

export interface RefreshState extends RefreshStatus {
  /** Artist folders in the library, how many have an MBID, how many similar-artist lists are held. */
  library: number;
  resolved: number;
  listsFetched: number;
  /** Artist photos rig has saved. */
  photosHeld: number;
  /** Library artists with no ListenBrainz match, so they take no part in recommendations. */
  unmatched: string[];
  /** Hand-set matches: library artist folder -> MusicBrainz ID. */
  overrides: Record<string, string>;
}

export type Clusters = Record<string, string[]>;

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await trackRequest(fetch(`${API}${path}`, init));
  if (!res.ok) throw new Error(await errorText(res));
  return res.json();
}

/** The route's `error` message; failing that, the status and whatever the body says. */
async function errorText(res: Response): Promise<string> {
  const text = await res.text();
  if (res.headers.get("Content-Type")?.includes("json")) {
    const { error } = JSON.parse(text) as { error?: string };
    if (error) return error;
  }
  return `${res.status} ${text}`;
}

const send = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const discoverApi = {
  refreshState: () => json<RefreshState>("/refresh"),

  /** True when a refresh started; false when one was already running. */
  async startRefresh(): Promise<boolean> {
    const res = await trackRequest(fetch(`${API}/refresh`, { method: "POST" }));
    if (res.status === 409) return false;
    if (!res.ok) throw new Error((await res.json()).error ?? `${res.status}`);
    return true;
  },

  recommendations: (cluster: string | null) =>
    json<Recommendations>(`/recommendations${cluster ? `?cluster=${encodeURIComponent(cluster)}` : ""}`),

  clusters: () => json<{ clusters: Clusters; library: string[] }>("/clusters"),

  saveClusters: (clusters: Clusters) => json<{ clusters: Clusters }>("/clusters", send("PUT", { clusters })),

  albums: (mbid: string) => json<{ albums: TopAlbum[] }>(`/albums?mbid=${encodeURIComponent(mbid)}`).then((r) => r.albums),

  /** `linkage` loosens the grouping when lower; `skip` names library artists to leave out. */
  suggestions: (opts: { linkage?: number; skip?: string[] } = {}) => {
    const q = new URLSearchParams();
    if (opts.linkage !== undefined) q.set("linkage", String(opts.linkage));
    for (const artist of opts.skip ?? []) q.append("skip", artist);
    const query = q.toString();
    return json<{ suggestions: Suggestion[]; linkage: number }>(`/suggestions${query && `?${query}`}`);
  },

  dismissed: () => json<{ dismissed: DismissedItem[] }>("/dismiss").then((r) => r.dismissed),

  searchArtists: (name: string) =>
    json<{ candidates: ArtistCandidate[] }>(`/artist-search?name=${encodeURIComponent(name)}`).then((r) => r.candidates),

  setOverride: (artist: string, mbid: string) => json<unknown>("/overrides", send("PUT", { artist, mbid })),

  removeOverride: (artist: string) => json<unknown>("/overrides", send("DELETE", { artist })),

  dismiss: (mbid: string) => json<unknown>("/dismiss", send("POST", { mbid })),

  undismiss: (mbid: string) => json<unknown>("/dismiss", send("DELETE", { mbid })),
};
