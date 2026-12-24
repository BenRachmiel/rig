import { startImport } from "@/lib/ingest/service";
import { remoteUserHeader, triggerRescan } from "@/lib/server-helpers";
import { badRequest, bodyOf, respond } from "../respond";

/** Import the approved albums. `revision` is that of the staged albums the owner was looking at. */
export async function POST(request: Request) {
  const { revision, ids } = await bodyOf(request);
  if (typeof revision !== "number" || !Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
    return badRequest("revision and ids required");
  }
  const user = await remoteUserHeader();
  return respond(() => startImport(revision, ids, () => void triggerRescan(user)));
}
