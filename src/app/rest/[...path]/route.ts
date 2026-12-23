import { PREAMP_URL } from "@/lib/env";
import { fetchUpstream, readLimited, upstreamPath } from "@/lib/upstream";

async function proxy(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const url = new URL(request.url);
  const safePath = upstreamPath(path);
  if (safePath === null) return new Response("Invalid path", { status: 400 });
  const target = `${PREAMP_URL}/rest/${safePath}${url.search}`;

  const upstreamHeaders = new Headers({
    "content-type": request.headers.get("content-type") ?? "application/octet-stream",
  });
  const range = request.headers.get("range");
  if (range) upstreamHeaders.set("range", range);

  // This route is reachable without signing in
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody ? await readLimited(request) : undefined;
  if (body === null) return new Response("Request body too large", { status: 413 });

  const upstream = await fetchUpstream(target, {
    method: request.method,
    headers: upstreamHeaders,
    body,
  });

  const headers = new Headers();
  for (const name of ["content-type", "content-length", "content-range", "accept-ranges"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }

  return new Response(upstream.body, { status: upstream.status, headers });
}

export const GET = proxy;
export const POST = proxy;
