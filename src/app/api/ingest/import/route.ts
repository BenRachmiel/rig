import { badRequest, bodyOf, route } from "@/lib/api-error";
import { startImport, view } from "@/lib/ingest/service";
import { remoteUserHeader, triggerRescan } from "@/lib/server-helpers";

/** Import the approved albums. `revision` is that of the staged albums the owner was looking at. */
export const POST = route(async (request: Request) => {
  const { revision, ids } = await bodyOf(request);
  if (typeof revision !== "number" || !Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
    throw badRequest("revision and ids required");
  }
  const user = await remoteUserHeader();
  startImport(revision, ids, () => void triggerRescan(user));
  return Response.json(view());
});
