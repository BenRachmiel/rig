import { NextRequest } from "next/server";
import { getState } from "@/lib/discover/service";
import { MIN_LINKAGE, suggestClusters } from "@/lib/discover/suggest";
import { reportStateError } from "@/lib/discover/state-error";

const LINKAGE_RANGE = { min: 0.02, max: 0.5 } as const;
const MAX_SKIP = 500;

/** `linkage` loosens or tightens the grouping; each `skip` names a library artist to leave out. */
export const GET = reportStateError(async (request: NextRequest) => {
  const params = request.nextUrl.searchParams;
  const linkage = params.has("linkage") ? Number(params.get("linkage")) : MIN_LINKAGE;
  if (!Number.isFinite(linkage) || linkage < LINKAGE_RANGE.min || linkage > LINKAGE_RANGE.max) {
    return Response.json({ error: `linkage must be a number from ${LINKAGE_RANGE.min} to ${LINKAGE_RANGE.max}` }, { status: 400 });
  }
  const skip = params.getAll("skip");
  if (skip.length > MAX_SKIP) {
    return Response.json({ error: `at most ${MAX_SKIP} artists can be skipped` }, { status: 400 });
  }
  const suggestions = suggestClusters(await getState(), { minLinkage: linkage, exclude: new Set(skip) });
  return Response.json({ suggestions, linkage });
});
