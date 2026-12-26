import { badRequest, bodyOf, route } from "@/lib/api-error";
import { findAlbum, pickAlbum, view } from "@/lib/ingest/service";

const MAX_LENGTH = 500;

/** Editions that a folder could be. It is a POST because the session keeps what it offered. */
export const POST = route(async (request: Request) => {
  const { id, query } = await bodyOf(request);
  if (typeof id !== "string") throw badRequest("id required");
  if (query !== undefined && typeof query !== "string") throw badRequest("query must be text");
  if (query && query.length > MAX_LENGTH) throw badRequest("The search is too long");
  return Response.json(await findAlbum(id, query?.trim() || null));
});

/** Use one of them. */
export const PUT = route(async (request: Request) => {
  const { id, edition } = await bodyOf(request);
  if (typeof id !== "string" || typeof edition !== "string") throw badRequest("id and edition required");
  await pickAlbum(id, edition);
  return Response.json(view());
});
