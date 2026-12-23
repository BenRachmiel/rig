import { dismissedItems } from "@/lib/discover/overview";
import { getState, persist } from "@/lib/discover/service";
import { reportStateError } from "@/lib/discover/state-error";

async function mbidFrom(request: Request): Promise<string | null> {
  const body = (await request.json().catch(() => null)) as { mbid?: unknown } | null;
  return typeof body?.mbid === "string" && body.mbid ? body.mbid : null;
}

export const GET = reportStateError(async () => {
  return Response.json({ dismissed: dismissedItems(await getState()) });
});

export const POST = reportStateError(async (request: Request) => {
  const mbid = await mbidFrom(request);
  if (!mbid) return Response.json({ error: "mbid required" }, { status: 400 });
  const state = await getState();
  if (!state.dismissed.includes(mbid)) {
    state.dismissed.push(mbid);
    await persist();
  }
  return Response.json({ dismissed: state.dismissed });
});

/** Undo a dismissal. */
export const DELETE = reportStateError(async (request: Request) => {
  const mbid = await mbidFrom(request);
  if (!mbid) return Response.json({ error: "mbid required" }, { status: 400 });
  const state = await getState();
  state.dismissed = state.dismissed.filter((m) => m !== mbid);
  await persist();
  return Response.json({ dismissed: state.dismissed });
});
