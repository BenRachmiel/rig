import { getState, persist } from "@/lib/discover/service";
import { badRequest, bodyOf, route } from "@/lib/api-error";

const MAX_NAME = 60;

export const GET = route(async () => {
  const { clusters, library } = await getState();
  return Response.json({ clusters, library });
});

/**
 * Replace all clusters. A new member has to be an artist folder in the library; one already in a
 * stored cluster is kept even after its folder has gone.
 */
export const PUT = route(async (request: Request) => {
  const { clusters } = await bodyOf(request);
  if (!clusters || typeof clusters !== "object" || Array.isArray(clusters)) {
    throw badRequest("clusters must be an object of name -> artist list");
  }

  const state = await getState();
  const known = new Set([...state.library, ...Object.values(state.clusters).flat()]);
  const next: Record<string, string[]> = {};
  for (const [name, members] of Object.entries(clusters)) {
    if (!name.trim() || name.length > MAX_NAME) {
      throw badRequest(`cluster names must be 1-${MAX_NAME} characters`);
    }
    if (!Array.isArray(members) || !members.every((m) => typeof m === "string")) {
      throw badRequest(`cluster "${name}" must be a list of artist names`);
    }
    const unknown = members.filter((m) => !known.has(m));
    if (unknown.length) {
      throw badRequest(`not in the library: ${unknown.join(", ")}`);
    }
    next[name] = [...new Set(members)];
  }

  state.clusters = next;
  await persist();
  return Response.json({ clusters: next });
});
