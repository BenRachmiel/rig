/** Rig's public listening stats. For the browser. */
import { fetchJson } from "@/lib/fetch-json";
import { localTimeZone, localTzMinutes } from "@/lib/listening-api";
import { jsonBody } from "@/lib/read-json";
import type { ListedPage, SharePage, Snapshot } from "@/types/public-stats";

/** The browser's clock, as preamp's parameters. */
export const clock = () => ({ tz: String(localTzMinutes()), zone: localTimeZone() });

export const shareApi = {
  mine: () => fetchJson<{ page: SharePage | null }>("/api/share"),
  preview: (showWhen: boolean) =>
    fetchJson<{ snapshot: Snapshot }>(`/api/share/preview?${new URLSearchParams({ showWhen: String(showWhen), ...clock() })}`),
  /** With `token`, changes that page, and fails if it is gone. */
  publish: (name: string, showWhen: boolean, token?: string) =>
    fetchJson<{ page: SharePage }>("/api/share", jsonBody("POST", { name, showWhen, token, ...clock() })),
  refresh: () => fetchJson<{ page: SharePage }>("/api/share", jsonBody("PUT", clock())),
  turnOff: () => fetchJson<null>("/api/share", { method: "DELETE" }),
  list: () => fetchJson<{ pages: ListedPage[] }>("/api/shares"),
  remove: (token: string) => fetchJson<null>(`/api/shares/${encodeURIComponent(token)}`, { method: "DELETE" }),
};

export const pageUrl = (origin: string, token: string) => `${origin}/s/${token}`;

// Without a script the frame cannot size itself, so it is given a height and scrolls
export const embedSnippet = (url: string) =>
  `<iframe src="${url}" title="Listening stats" width="100%" height="800" style="border:0" loading="lazy"></iframe>`;
