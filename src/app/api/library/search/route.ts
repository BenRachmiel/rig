import { NextRequest } from "next/server";
import { badRequest, route } from "@/lib/api-error";
import { db } from "@/lib/db";
import { searchTracks } from "@/lib/search";
import { refreshIndex } from "@/lib/search/service";

const MAX_QUERY = 200;
const LIMIT = 30;

export const GET = route(async (request: NextRequest) => {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (!query || query.length > MAX_QUERY) throw badRequest(`q must be 1-${MAX_QUERY} characters`);
  const indexing = refreshIndex();
  return Response.json({ hits: searchTracks(db(), query, LIMIT), indexing });
});
