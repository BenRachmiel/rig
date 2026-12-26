import { findAlbum, pickAlbum } from "@/lib/ingest/service";
import { answer, badRequest, bodyOf, respond } from "../respond";

const MAX_LENGTH = 500;

/** Editions that a folder could be. It is a POST because the session keeps what it offered. */
export async function POST(request: Request) {
  const { id, query } = await bodyOf(request);
  if (typeof id !== "string") return badRequest("id required");
  if (query !== undefined && typeof query !== "string") return badRequest("query must be text");
  if (query && query.length > MAX_LENGTH) return badRequest("The search is too long");
  return answer(() => findAlbum(id, query?.trim() || null));
}

/** Use one of them. */
export async function PUT(request: Request) {
  const { id, edition } = await bodyOf(request);
  if (typeof id !== "string" || typeof edition !== "string") return badRequest("id and edition required");
  return respond(() => pickAlbum(id, edition));
}
