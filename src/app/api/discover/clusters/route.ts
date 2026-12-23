import { getState, persist } from "@/lib/discover/service";
import { reportStateError } from "@/lib/discover/state-error";

const MAX_NAME = 60;

export const GET = reportStateError(async () => {
  const { clusters, library } = await getState();
  return Response.json({ clusters, library });
});

/**
 * Replace all clusters. A new member has to be an artist folder in the library; one already in a
 * stored cluster is kept even after its folder has gone.
 */
export const PUT = reportStateError(async (request: Request) => {
  const body = (await request.json().catch(() => null)) as { clusters?: unknown } | null;
  const clusters = body?.clusters;
  if (!clusters || typeof clusters !== "object" || Array.isArray(clusters)) {
    return Response.json({ error: "clusters must be an object of name -> artist list" }, { status: 400 });
  }

  const state = await getState();
  const known = new Set([...state.library, ...Object.values(state.clusters).flat()]);
  const next: Record<string, string[]> = {};
  for (const [name, members] of Object.entries(clusters)) {
    if (!name.trim() || name.length > MAX_NAME) {
      return Response.json({ error: `cluster names must be 1-${MAX_NAME} characters` }, { status: 400 });
    }
    if (!Array.isArray(members) || !members.every((m) => typeof m === "string")) {
      return Response.json({ error: `cluster "${name}" must be a list of artist names` }, { status: 400 });
    }
    const unknown = members.filter((m) => !known.has(m));
    if (unknown.length) {
      return Response.json({ error: `not in the library: ${unknown.join(", ")}` }, { status: 400 });
    }
    next[name] = [...new Set(members)];
  }

  state.clusters = next;
  await persist();
  return Response.json({ clusters: next });
});
