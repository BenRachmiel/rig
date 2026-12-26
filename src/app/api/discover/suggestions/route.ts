import { NextRequest } from "next/server";
import { getState } from "@/lib/discover/service";
import { MIN_LINKAGE, suggestClusters } from "@/lib/discover/suggest";
import { badRequest, route } from "@/lib/api-error";

const LINKAGE_RANGE = { min: 0.02, max: 0.5 } as const;
const MAX_SKIP = 500;

/** `linkage` loosens or tightens the grouping; each `skip` names a library artist to leave out. */
export const GET = route(async (request: NextRequest) => {
  const params = request.nextUrl.searchParams;
  const linkage = params.has("linkage") ? Number(params.get("linkage")) : MIN_LINKAGE;
  if (!Number.isFinite(linkage) || linkage < LINKAGE_RANGE.min || linkage > LINKAGE_RANGE.max) {
    throw badRequest(`linkage must be a number from ${LINKAGE_RANGE.min} to ${LINKAGE_RANGE.max}`);
  }
  const skip = params.getAll("skip");
  if (skip.length > MAX_SKIP) {
    throw badRequest(`at most ${MAX_SKIP} artists can be skipped`);
  }
  const suggestions = suggestClusters(await getState(), { minLinkage: linkage, exclude: new Set(skip) });
  return Response.json({ suggestions, linkage });
});
