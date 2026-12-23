import { NextRequest } from "next/server";
import { getState } from "@/lib/discover/service";
import { recommend } from "@/lib/discover/recommend";
import { reportStateError } from "@/lib/discover/state-error";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

export const GET = reportStateError(async (request: NextRequest) => {
  const params = request.nextUrl.searchParams;
  const cluster = params.get("cluster");
  const limit = params.has("limit") ? Number(params.get("limit")) : DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return Response.json({ error: `limit must be an integer from 1 to ${MAX_LIMIT}` }, { status: 400 });
  }

  const result = recommend(await getState(), cluster, limit);
  if (!result) return Response.json({ error: "Unknown cluster" }, { status: 404 });
  return Response.json(result);
});
