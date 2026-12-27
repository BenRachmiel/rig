import { jsonBody, readJson } from "@/lib/read-json";
import type { AlbumEdits, EditionOption, InboxEntry, IngestView } from "@/lib/ingest/types";

const API = "/api/ingest";

const request = async <T = IngestView>(path: string, method: string, body?: unknown): Promise<T> =>
  readJson(await fetch(`${API}${path}`, body === undefined ? { method } : jsonBody(method, body)));

/** Every call but `find` answers with the session as it then is. */
export const ingestApi = {
  view: () => request("", "GET"),
  scan: (manual: boolean) => request(manual ? "?manual" : "", "POST"),
  stop: () => request("", "DELETE"),
  send: (message: string) => request("/message", "POST", { message }),
  edit: (id: string, edits: AlbumEdits & { cover?: string }) => request("/album", "PATCH", { id, ...edits }),
  /** Editions for a folder, from a search or a link, or else from what is known of it. */
  find: (id: string, query?: string) => request<EditionOption[]>("/editions", "POST", { id, query }),
  pick: (id: string, edition: string) => request("/editions", "PUT", { id, edition }),
  /** Stage a folder with the names its files already give. */
  fromFiles: (id: string) => request("/from-files", "POST", { id }),
  uploadCover: async (id: string, image: File): Promise<IngestView> => {
    const form = new FormData();
    form.set("id", id);
    form.set("image", image);
    return readJson(await fetch(`${API}/cover`, { method: "POST", body: form }));
  },
  files: (dir: string) => request<InboxEntry[]>(`/files?dir=${encodeURIComponent(dir)}`, "GET"),
  remove: (path: string) => request("/files", "DELETE", { path }),
  import: (revision: number, ids: string[]) => request("/import", "POST", { revision, ids }),
};
