/** Rig's public listening stats. For the browser. */
import { localTimeZone, localTzMinutes } from "@/lib/listening-api";
import { jsonBody, readJson } from "@/lib/read-json";
import { trackRequest } from "@/stores/net-store";
import type { ListedPage, SharePage, Snapshot } from "@/types/public-stats";

const api = async <T>(path: string, init?: RequestInit): Promise<T> => readJson<T>(await trackRequest(fetch(path, init)));

const clock = () => ({ tz: String(localTzMinutes()), zone: localTimeZone() });

export const shareApi = {
  mine: () => api<{ page: SharePage | null }>("/api/share"),
  preview: (showWhen: boolean) =>
    api<{ snapshot: Snapshot }>(`/api/share/preview?${new URLSearchParams({ showWhen: String(showWhen), ...clock() })}`),
  publish: (name: string, showWhen: boolean) =>
    api<{ page: SharePage }>("/api/share", jsonBody("POST", { name, showWhen, ...clock() })),
  refresh: () => api<{ page: SharePage }>("/api/share", jsonBody("PUT", clock())),
  turnOff: () => api<null>("/api/share", { method: "DELETE" }),
  list: () => api<{ pages: ListedPage[] }>("/api/shares"),
  remove: (token: string) => api<null>(`/api/shares/${encodeURIComponent(token)}`, { method: "DELETE" }),
};

export const pageUrl = (origin: string, token: string) => `${origin}/s/${token}`;

// Without a script the frame cannot size itself, so it is given a height and scrolls
export const embedSnippet = (url: string) =>
  `<iframe src="${url}" title="Listening stats" width="100%" height="800" style="border:0" loading="lazy"></iframe>`;
