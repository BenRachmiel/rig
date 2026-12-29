/** The signed-in user's own public page. */
import { ApiError, bodyOf, failAs, route } from "@/lib/api-error";
import { db } from "@/lib/db";
import { preampHeaders } from "@/lib/identity";
import { pageOf, publicName, publish, refresh, takeSnapshot, turnOff } from "@/lib/public-stats";
import { whoami } from "@/lib/whoami";

const caller = (request: Request) => {
  const headers = preampHeaders(request.headers);
  return { headers, subject: headers["remote-user"] };
};

export const GET = route((request: Request) => Response.json({ page: pageOf(db(), caller(request).subject) }));

/** Publicize. */
export const POST = route(async (request: Request) => {
  const name = publicName((await bodyOf(request)).name);
  const { headers, subject } = caller(request);
  const { id } = await failAs(502, () => whoami(headers));
  const snapshot = await failAs(502, () => takeSnapshot(headers));
  return Response.json({ page: publish(db(), { subject, id }, name, snapshot) });
});

/** Refresh. */
export const PUT = route(async (request: Request) => {
  const { headers, subject } = caller(request);
  const snapshot = await failAs(502, () => takeSnapshot(headers));
  const page = refresh(db(), subject, snapshot);
  if (!page) throw new ApiError("Your stats are not public", 404);
  return Response.json({ page });
});

export const DELETE = route((request: Request) => {
  turnOff(db(), caller(request).subject);
  return new Response(null, { status: 204 });
});
