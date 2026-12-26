import { IngestError, view } from "@/lib/ingest/service";

/** Runs an action and answers with the session as it then is, or with what is wrong. */
export const respond = (action: () => void | Promise<void>) =>
  answer(async () => {
    await action();
    return view();
  });

/** Answers with what an action returns, or with what is wrong. */
export async function answer(action: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await action());
  } catch (e) {
    if (!(e instanceof IngestError)) throw e;
    return Response.json({ error: e.message }, { status: e.status });
  }
}

/** The request's JSON object, or an empty one. */
export async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
}

export const badRequest = (error: string) => Response.json({ error }, { status: 400 });
