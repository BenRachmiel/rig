import { badRequest, bodyOf, route } from "@/lib/api-error";
import { editAlbum, view } from "@/lib/ingest/service";
import type { AlbumEdits } from "@/lib/ingest/types";

const FIELDS = ["artist", "album", "year", "genre", "cover"] as const;

/** The owner's corrections to a staged album. */
export const PATCH = route(async (request: Request) => {
  const { id, titles, swap, ...fields } = await bodyOf(request);
  if (typeof id !== "string") throw badRequest("id required");
  const edits: AlbumEdits = {};
  for (const name of FIELDS) {
    const value = fields[name];
    if (value === undefined) continue;
    if (typeof value !== "string") throw badRequest(`${name} must be text`);
    edits[name] = value.trim();
  }
  if (titles !== undefined) {
    if (typeof titles !== "object" || titles === null || !Object.values(titles).every((t) => typeof t === "string")) {
      throw badRequest("titles must map tracks to text");
    }
    edits.titles = Object.fromEntries(Object.entries(titles as Record<string, string>).map(([k, t]) => [k, t.trim()]));
  }
  if (swap !== undefined) {
    if (!Array.isArray(swap) || swap.length !== 2 || !swap.every((t) => typeof t === "string")) {
      throw badRequest("swap must name two tracks");
    }
    edits.swap = swap as [string, string];
  }
  await editAlbum(id, edits);
  return Response.json(view());
});
