import { PREAMP_ADMIN_URL } from "@/lib/env";
import { userOf } from "@/lib/identity";
import { headers as getHeaders } from "next/headers";
import { fetchUpstream, readLimited, upstreamPath } from "@/lib/upstream";

const RESOURCES = new Set(["whoami", "credentials", "stats", "listening", "scan", "issues"]);

async function proxy(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params;
  const url = new URL(request.url);
  const safePath = upstreamPath(path);
  if (safePath === null || !RESOURCES.has(path[0])) return new Response("Unknown endpoint", { status: 404 });
  const target = `${PREAMP_ADMIN_URL}/admin/${safePath}${url.search}`;

  const incomingHeaders = await getHeaders();
  const headers = new Headers();
  headers.set("content-type", request.headers.get("content-type") ?? "application/json");

  // preamp files credentials and listening under this name
  headers.set("remote-user", userOf(incomingHeaders));

  const init: RequestInit = {
    method: request.method,
    headers,
  };

  if (request.method !== "GET" && request.method !== "HEAD") {
    const body = await readLimited(request);
    if (body === null) return new Response("Request body too large", { status: 413 });
    init.body = body;
  }

  const upstream = await fetchUpstream(target, init);

  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" },
  });
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const DELETE = proxy;
export const PATCH = proxy;
