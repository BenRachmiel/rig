import { badRequest, bodyOf, route } from "@/lib/api-error";
import { useFiles, view } from "@/lib/ingest/service";

/** Stage a folder with the names its own files give. */
export const POST = route(async (request: Request) => {
  const { id } = await bodyOf(request);
  if (typeof id !== "string") throw badRequest("id required");
  await useFiles(id);
  return Response.json(view());
});
