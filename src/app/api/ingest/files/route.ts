import { badRequest, bodyOf, route } from "@/lib/api-error";
import { deleteFromInbox, inboxEntries, view } from "@/lib/ingest/service";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/** What is in a folder of the inbox. */
export const GET = route(async (request: NextRequest) =>
  Response.json(await inboxEntries(request.nextUrl.searchParams.get("dir") ?? "")),
);

/** Delete a file or folder from the inbox. */
export const DELETE = route(async (request: Request) => {
  const { path } = await bodyOf(request);
  if (typeof path !== "string" || !path) throw badRequest("path required");
  await deleteFromInbox(path);
  return Response.json(view());
});
