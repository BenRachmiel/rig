/** The signed-in user's own public page. */
import { ApiError, bodyOf, failAs, route } from "@/lib/api-error";
import { db } from "@/lib/db";
import { preampHeaders } from "@/lib/identity";
import { clockOf, dropStale, pageOf, publicName, publish, refresh, takeSnapshot, turnOff } from "@/lib/public-stats";
import { whoami } from "@/lib/whoami";

const caller = (request: Request) => {
  const headers = preampHeaders(request.headers);
  return { headers, subject: headers["remote-user"] };
};

/** Who preamp says the caller is now, dropping any page an earlier account of theirs left behind. */
async function account(request: Request) {
  const { headers, subject } = caller(request);
  const me = await failAs(502, () => whoami(headers));
  dropStale(db(), subject, me.id);
  return { headers, subject, ...me };
}

/** Asked again right before storing: reading the stats takes long enough to be shut out meanwhile. */
async function stillActive(request: Request) {
  const me = await account(request);
  if (me.status !== "active") throw new ApiError(`Your account is ${me.status}`, 403);
  return me;
}

export const GET = route(async (request: Request) => {
  const { subject } = await account(request);
  return Response.json({ page: pageOf(db(), subject) });
});

/** Publicize. */
export const POST = route(async (request: Request) => {
  const body = await bodyOf(request);
  const name = publicName(body.name);
  const { headers } = await account(request);
  const snapshot = await failAs(502, () => takeSnapshot(headers, body.showWhen === true, clockOf(body)));
  const { subject, id } = await stillActive(request);
  return Response.json({ page: publish(db(), { subject, id }, name, snapshot) });
});

/** Refresh, keeping the choice made when publicizing. */
export const PUT = route(async (request: Request) => {
  const body = await bodyOf(request);
  const { headers, subject } = await account(request);
  const notPublic = () => new ApiError("Your stats are not public", 404);
  const current = pageOf(db(), subject);
  if (!current) throw notPublic();
  const snapshot = await failAs(502, () => takeSnapshot(headers, current.showWhen, clockOf(body)));
  await stillActive(request);
  const page = refresh(db(), subject, current.token, snapshot);
  if (!page) throw notPublic();
  return Response.json({ page });
});

export const DELETE = route((request: Request) => {
  turnOff(db(), caller(request).subject);
  return new Response(null, { status: 204 });
});
