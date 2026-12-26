import { NextRequest } from "next/server";
import { badRequest, failAs, route } from "@/lib/api-error";
import { searchArtists } from "@/lib/discover/artist-search";

const MAX_NAME = 120;

export const GET = route(async (request: NextRequest) => {
  const name = request.nextUrl.searchParams.get("name")?.trim() ?? "";
  if (!name || name.length > MAX_NAME) throw badRequest(`name must be 1-${MAX_NAME} characters`);
  return Response.json({ candidates: await failAs(502, () => searchArtists(name)) });
});
