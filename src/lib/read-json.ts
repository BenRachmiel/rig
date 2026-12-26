/** Reading the answers of rig's own API. For the browser. */

export class RequestError extends Error {
  /** `code` is the Subsonic error code, for a failure that preamp reported. */
  constructor(message: string, readonly status: number, readonly code?: number) {
    super(message);
  }
}

/** The route's `error` message; failing that, the status and whatever the body says. */
function errorText(status: number, body: string): string {
  try {
    const { error } = JSON.parse(body);
    if (typeof error === "string") return error;
  } catch {
    // Not JSON: from a proxy in between
  }
  return `${status} ${body}`;
}

/** The body of an answer, or a RequestError. preamp reports its own errors as HTTP 200 with a failed status in the body. */
export async function readJson<T>(res: Response): Promise<T> {
  if (!res.ok) throw new RequestError(errorText(res.status, await res.text()), res.status);
  if (res.status === 204) return null as T;
  const data = await res.json();
  const body = data?.["subsonic-response"];
  if (body?.status === "failed") throw new RequestError(body.error?.message ?? "Request failed", res.status, body.error?.code);
  return data;
}

export const jsonBody = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
