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

/**
 * Asked again right before storing: reading the stats takes long enough to be shut out meanwhile, or
 * deleted, when asking makes a new account under the same name.
 */
async function stillActive(request: Request, id: string) {
  const me = await account(request);
  if (me.id !== id) throw new ApiError("Your account was replaced meanwhile", 409);
  if (me.status !== "active") throw new ApiError(`Your account is ${me.status}`, 403);
  return me;
}

const notPublic = () => new ApiError("Your stats are not public", 404);

export const GET = route(async (request: Request) => {
  const { subject } = await account(request);
  return Response.json({ page: pageOf(db(), subject) });
});

/** Publicize, or with `token` change the page at that link. */
export const POST = route(async (request: Request) => {
  const body = await bodyOf(request);
  const name = publicName(body.name);
  const { headers, id } = await account(request);
  const clock = clockOf(body);
  const taken = await failAs(502, () => takeSnapshot(headers, body.showWhen === true, clock));
  const { subject } = await stillActive(request, id);
  // An edit must not bring back, under a new link, a page removed meanwhile
  if (body.token !== undefined && pageOf(db(), subject)?.token !== body.token) throw notPublic();
  return Response.json({ page: publish(db(), { subject, id }, name, taken, clock) });
});

/** Refresh, keeping the choice made when publicizing. */
export const PUT = route(async (request: Request) => {
  const body = await bodyOf(request);
  const { headers, subject, id } = await account(request);
  const current = pageOf(db(), subject);
  if (!current) throw notPublic();
  const clock = clockOf(body);
  const taken = await failAs(502, () => takeSnapshot(headers, current.showWhen, clock));
  await stillActive(request, id);
  const page = refresh(db(), subject, current.token, taken, clock);
  if (!page) throw notPublic();
  return Response.json({ page });
});

export const DELETE = route((request: Request) => {
  turnOff(db(), caller(request).subject);
  return new Response(null, { status: 204 });
});
