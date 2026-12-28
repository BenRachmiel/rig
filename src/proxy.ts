import { NextResponse, type NextRequest } from "next/server";
import { preampHeaders } from "@/lib/identity";
import { whoami } from "@/lib/whoami";
import type { Me } from "@/types/api";

export const config = { matcher: ["/api/:path*", "/ingest/:path*", "/library-maintenance/:path*", "/users/:path*"] };

const READS = new Set(["GET", "HEAD", "OPTIONS"]);
/** What any active user may change: their own stars, plays and credentials. */
const OWN = /^\/api\/(reverb|preamp\/credentials)(\/|$)/;
/** Pages and reads for admins only: the inbox and other accounts are nobody else's business. */
const ADMIN_ONLY = /^\/(api\/ingest|api\/preamp\/users|ingest|library-maintenance|users)(\/|$)/;

/** A write is for admins unless listed above, so a new route starts out closed. */
const needsAdmin = (method: string, path: string) =>
  ADMIN_ONLY.test(path) || (!READS.has(method) && !OWN.test(path));

/** How long an answer about a user is reused, so that one disabled loses access soon. */
const REUSE_MS = 10_000;
const answers = new Map<string, { until: number; me: Promise<Me> }>();

function ask(headers: Record<string, string>): Promise<Me> {
  const key = JSON.stringify(headers);
  const known = answers.get(key);
  if (known && Date.now() < known.until) return known.me;
  const me = whoami(headers);
  answers.set(key, { until: Date.now() + REUSE_MS, me });
  me.catch(() => answers.delete(key));
  return me;
}

export async function proxy(request: NextRequest) {
  // Other sites, sibling subdomains included, get nothing from the API with the user's cookie.
  // Absent on non-browser clients, which carry no ambient cookie to abuse
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const site = request.headers.get("sec-fetch-site");
  if (isApi && (site === "cross-site" || site === "same-site")) {
    return new NextResponse("Cross-site request refused", { status: 403 });
  }
  // Those waiting for approval must still be able to learn that they are
  if (pathname === "/api/me") return NextResponse.next();

  const refuse = (error: string, status: number) =>
    isApi ? NextResponse.json({ error }, { status }) : NextResponse.redirect(new URL("/library", request.url));

  let me: Me;
  try {
    me = await ask(preampHeaders(request.headers));
  } catch (e) {
    console.error("cannot check the user:", e);
    return refuse("Could not check who you are", 503);
  }
  if (me.status !== "active") return refuse(`Your account is ${me.status}`, 403);
  if (needsAdmin(request.method, pathname) && !me.admin) return refuse("Only an admin can do that", 403);
  return NextResponse.next();
}
