import { dismissedItems } from "@/lib/discover/overview";
import { getState, persist } from "@/lib/discover/service";
import { badRequest, bodyOf, route } from "@/lib/api-error";

async function mbidFrom(request: Request): Promise<string> {
  const { mbid } = await bodyOf(request);
  if (typeof mbid !== "string" || !mbid) throw badRequest("mbid required");
  return mbid;
}

export const GET = route(async () => {
  return Response.json({ dismissed: dismissedItems(await getState()) });
});

export const POST = route(async (request: Request) => {
  const mbid = await mbidFrom(request);
  const state = await getState();
  if (!state.dismissed.includes(mbid)) {
    state.dismissed.push(mbid);
    await persist();
  }
  return Response.json({ dismissed: state.dismissed });
});

/** Undo a dismissal. */
export const DELETE = route(async (request: Request) => {
  const mbid = await mbidFrom(request);
  const state = await getState();
  state.dismissed = state.dismissed.filter((m) => m !== mbid);
  await persist();
  return Response.json({ dismissed: state.dismissed });
});
