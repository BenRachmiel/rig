import { editAlbum } from "@/lib/ingest/service";
import type { AlbumEdits } from "@/lib/ingest/types";
import { badRequest, bodyOf, respond } from "../respond";

const FIELDS = ["artist", "album", "year", "genre", "cover"] as const;

/** The owner's corrections to a staged album. */
export async function PATCH(request: Request) {
  const { id, titles, ...fields } = await bodyOf(request);
  if (typeof id !== "string") return badRequest("id required");
  const edits: AlbumEdits = {};
  for (const name of FIELDS) {
    const value = fields[name];
    if (value === undefined) continue;
    if (typeof value !== "string") return badRequest(`${name} must be text`);
    edits[name] = value.trim();
  }
  if (titles !== undefined) {
    if (typeof titles !== "object" || titles === null || !Object.values(titles).every((t) => typeof t === "string")) {
      return badRequest("titles must map tracks to text");
    }
    edits.titles = Object.fromEntries(Object.entries(titles as Record<string, string>).map(([k, t]) => [k, t.trim()]));
  }
  return respond(() => editAlbum(id, edits));
}
