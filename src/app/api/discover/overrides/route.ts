import { getState, persist } from "@/lib/discover/service";
import { badRequest, bodyOf, route } from "@/lib/api-error";

const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Match a library artist to a MusicBrainz artist by hand. It wins over the automatic lookup. */
export const PUT = route(async (request: Request) => {
  const { artist, mbid } = await bodyOf(request);
  if (typeof artist !== "string" || typeof mbid !== "string" || !MBID.test(mbid)) {
    throw badRequest("artist and a MusicBrainz mbid required");
  }
  const state = await getState();
  if (!state.library.includes(artist)) {
    throw badRequest(`not in the library: ${artist}`);
  }
  state.overrides[artist] = mbid;
  await persist();
  return Response.json({ overrides: state.overrides });
});

/** Go back to the automatic match. */
export const DELETE = route(async (request: Request) => {
  const { artist } = await bodyOf(request);
  if (typeof artist !== "string") throw badRequest("artist required");
  const state = await getState();
  delete state.overrides[artist];
  await persist();
  return Response.json({ overrides: state.overrides });
});
