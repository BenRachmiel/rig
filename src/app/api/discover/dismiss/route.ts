import { dismissedItems } from "@/lib/discover/overview";
import { getState, persist } from "@/lib/discover/service";

async function mbidFrom(request: Request): Promise<string | null> {
  const body = (await request.json().catch(() => null)) as { mbid?: unknown } | null;
  return typeof body?.mbid === "string" && body.mbid ? body.mbid : null;
}

export async function GET() {
  return Response.json({ dismissed: dismissedItems(await getState()) });
}

export async function POST(request: Request) {
  const mbid = await mbidFrom(request);
  if (!mbid) return Response.json({ error: "mbid required" }, { status: 400 });
  const state = await getState();
  if (!state.dismissed.includes(mbid)) {
    state.dismissed.push(mbid);
    await persist();
  }
  return Response.json({ dismissed: state.dismissed });
}

/** Undo a dismissal. */
export async function DELETE(request: Request) {
  const mbid = await mbidFrom(request);
  if (!mbid) return Response.json({ error: "mbid required" }, { status: 400 });
  const state = await getState();
  state.dismissed = state.dismissed.filter((m) => m !== mbid);
  await persist();
  return Response.json({ dismissed: state.dismissed });
}
