import { NextRequest } from "next/server";
import { getState } from "@/lib/discover/service";
import { recommend } from "@/lib/discover/recommend";
import { ApiError, badRequest, route } from "@/lib/api-error";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

export const GET = route(async (request: NextRequest) => {
  const params = request.nextUrl.searchParams;
  const cluster = params.get("cluster");
  const limit = params.has("limit") ? Number(params.get("limit")) : DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw badRequest(`limit must be an integer from 1 to ${MAX_LIMIT}`);
  }

  const result = recommend(await getState(), cluster, limit);
  if (!result) throw new ApiError("Unknown cluster", 404);
  return Response.json(result);
});
