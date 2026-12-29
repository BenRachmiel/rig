import { NextRequest } from "next/server";
import { linksOf, type About } from "@/lib/about/lookup";
import { aboutOf, subject } from "@/lib/about/of";
import { route } from "@/lib/api-error";

export const GET = route(async (request: NextRequest) => {
  const { artist, album } = subject(request.nextUrl.searchParams);
  const { found, state, at, due, failed } = await aboutOf(artist, album, { refresh: request.nextUrl.searchParams.has("refresh") });
  const about: About | null = found && {
    article: found.article,
    links: linksOf(found.entity, found.mbid, state.links[found.mbid]?.relations ?? []),
  };
  return Response.json({ about, at, due, failed });
});
