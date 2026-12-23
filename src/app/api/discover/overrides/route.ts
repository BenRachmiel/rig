import { getState, persist } from "@/lib/discover/service";
import { reportStateError } from "@/lib/discover/state-error";

const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function bodyOf(request: Request): Promise<{ artist?: unknown; mbid?: unknown } | null> {
  return (await request.json().catch(() => null)) as { artist?: unknown; mbid?: unknown } | null;
}

/** Match a library artist to a MusicBrainz artist by hand. It wins over the automatic lookup. */
export const PUT = reportStateError(async (request: Request) => {
  const body = await bodyOf(request);
  if (typeof body?.artist !== "string" || typeof body.mbid !== "string" || !MBID.test(body.mbid)) {
    return Response.json({ error: "artist and a MusicBrainz mbid required" }, { status: 400 });
  }
  const state = await getState();
  if (!state.library.includes(body.artist)) {
    return Response.json({ error: `not in the library: ${body.artist}` }, { status: 400 });
  }
  state.overrides[body.artist] = body.mbid;
  await persist();
  return Response.json({ overrides: state.overrides });
});

/** Go back to the automatic match. */
export const DELETE = reportStateError(async (request: Request) => {
  const body = await bodyOf(request);
  if (typeof body?.artist !== "string") return Response.json({ error: "artist required" }, { status: 400 });
  const state = await getState();
  delete state.overrides[body.artist];
  await persist();
  return Response.json({ overrides: state.overrides });
});
