import { db } from "@/lib/db";
import { PREAMP_ADMIN_URL } from "@/lib/env";
import { preampHeaders } from "@/lib/identity";
import { removeByUser } from "@/lib/public-stats";
import { fetchUpstream, readLimited, upstreamPath } from "@/lib/upstream";

const RESOURCES = new Set(["whoami", "credentials", "stats", "listening", "playcounts", "scan", "issues", "users"]);

async function proxy(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params;
  const url = new URL(request.url);
  const safePath = upstreamPath(path);
  if (safePath === null || !RESOURCES.has(path[0])) return new Response("Unknown endpoint", { status: 404 });
  const target = `${PREAMP_ADMIN_URL}/admin/${safePath}${url.search}`;

  // preamp takes our word for who this is, and applies their role
  const headers = new Headers(preampHeaders(request.headers));
  headers.set("content-type", request.headers.get("content-type") ?? "application/json");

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
  // An account removed or shut out here loses its public page with it
  if (upstream.ok && path[0] === "users" && path[1]) {
    const shutOut =
      request.method === "DELETE" || (request.method === "PATCH" && (await upstream.clone().json()).status !== "active");
    if (shutOut) removeByUser(db(), path[1]);
  }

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
