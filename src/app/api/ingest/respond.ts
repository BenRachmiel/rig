import { IngestError, view } from "@/lib/ingest/service";

/** Runs an action and answers with the session as it then is, or with what is wrong. */
export async function respond(action: () => void | Promise<void>): Promise<Response> {
  try {
    await action();
    return Response.json(view());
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
