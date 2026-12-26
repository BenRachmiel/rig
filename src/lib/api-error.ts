/** Reporting errors from route handlers. Server only. */

/** A failure to tell the client about, with the HTTP status to do it with. */
export class ApiError extends Error {
  override name = "ApiError";
  constructor(message: string, readonly status: number, options?: ErrorOptions) {
    super(message, options);
  }
}

export const badRequest = (message: string) => new ApiError(message, 400);

// By name: an error kept on globalThis is shared between route bundles, each with its own class.
const isApiError = (e: unknown): e is ApiError => e instanceof Error && e.name === "ApiError";

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Wraps a route handler, so that whatever it throws is answered as `{ error }`. */
export const route =
  <A extends unknown[]>(handler: (...args: A) => Response | Promise<Response>) =>
  async (...args: A): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (e) {
      if (isApiError(e)) return Response.json({ error: e.message }, { status: e.status });
      console.error("request failed:", e);
      return Response.json({ error: messageOf(e) }, { status: 500 });
    }
  };

/** Runs `work`, reporting a failure with this status: 502 when it is another service's. */
export async function failAs<T>(status: number, work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    throw isApiError(e) ? e : new ApiError(messageOf(e), status, { cause: e });
  }
}

/** The request's JSON object, or an empty one. */
export async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
}
