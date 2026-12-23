/** The saved state could not be read: corrupt, or an I/O error. */
export class StateError extends Error {
  override name = "StateError";
  constructor(file: string, cause: unknown) {
    super(`Cannot read ${file}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
  }
}

/** Answer an unreadable state with its reason, where Next would send a bare 500. Other errors propagate. */
export const reportStateError =
  <A extends unknown[]>(handler: (...args: A) => Promise<Response>) =>
  async (...args: A): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (e) {
      // By name: the rejected load is shared between route bundles, each with its own class.
      if (!(e instanceof Error) || e.name !== "StateError") throw e;
      return Response.json({ error: e.message }, { status: 500 });
    }
  };
