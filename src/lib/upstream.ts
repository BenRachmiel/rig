/** preamp's own cap on request bodies; rig must not buffer more on its behalf. */
export const MAX_PROXY_BODY_BYTES = 1024 * 1024;

/** fetch, with an unreachable upstream as a 502 response. */
export async function fetchUpstream(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (e) {
    console.error("upstream unreachable:", e);
    return Response.json({ error: "preamp is unreachable" }, { status: 502 });
  }
}

/** Encode route segments for an upstream URL, or null if they could leave the intended prefix. */
export function upstreamPath(segments: string[]): string | null {
  const escapes = (s: string) => s === "" || s === "." || s === ".." || /[/\\]/.test(s);
  return segments.some(escapes) ? null : segments.map(encodeURIComponent).join("/");
}

/** The request body, or null once it exceeds the limit, whatever Content-Length claims. */
export async function readLimited(request: Request, limit = MAX_PROXY_BODY_BYTES): Promise<ArrayBuffer | null> {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.byteLength;
    if (size > limit) {
      await reader!.cancel();
      return null;
    }
    chunks.push(part.value as Uint8Array<ArrayBuffer>);
  }
  return new Blob(chunks).arrayBuffer();
}
