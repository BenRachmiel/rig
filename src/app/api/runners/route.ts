import { badRequest, bodyOf, failAs, route } from "@/lib/api-error";
import { stop } from "@/lib/runners/registry";
import { findRunner, runnerStatuses } from "@/lib/runners/runners";
import { callerHeaders } from "@/lib/server-helpers";

async function chosen(request: Request) {
  const { id } = await bodyOf(request);
  const runner = findRunner(id);
  if (!runner) throw badRequest("no such runner");
  return { id: id as string, runner };
}

export const GET = route(async () => Response.json({ runners: runnerStatuses() }));

export const POST = route(async (request: Request) => {
  const { runner } = await chosen(request);
  const user = await callerHeaders();
  await failAs(503, () => runner.start(user));
  return Response.json({ runners: runnerStatuses() }, { status: 202 });
});

export const DELETE = route(async (request: Request) => {
  stop((await chosen(request)).id);
  return Response.json({ runners: runnerStatuses() });
});
