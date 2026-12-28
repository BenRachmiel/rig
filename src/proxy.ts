import { NextResponse, type NextRequest } from "next/server";
import { isAdmin, userOf } from "@/lib/identity";

export const config = { matcher: ["/api/:path*", "/ingest/:path*", "/library-maintenance/:path*"] };

const READS = new Set(["GET", "HEAD", "OPTIONS"]);
/** What anyone signed in may change: their own stars, plays and credentials. */
const OWN = /^\/api\/(reverb|preamp\/credentials)(\/|$)/;
/** Pages and reads for admins only: the inbox is nobody else's business. */
const ADMIN_ONLY = /^\/(api\/ingest|ingest|library-maintenance)(\/|$)/;

/** A write is for admins unless listed above, so a new route starts out closed. */
const needsAdmin = (method: string, path: string) =>
  ADMIN_ONLY.test(path) || (!READS.has(method) && !OWN.test(path));

export function proxy(request: NextRequest) {
  // Other sites, sibling subdomains included, get nothing from the API with the user's cookie.
  // Absent on non-browser clients, which carry no ambient cookie to abuse
  const { pathname } = request.nextUrl;
  const site = request.headers.get("sec-fetch-site");
  if (pathname.startsWith("/api/") && (site === "cross-site" || site === "same-site")) {
    return new NextResponse("Cross-site request refused", { status: 403 });
  }
  if (needsAdmin(request.method, pathname) && !isAdmin(userOf(request.headers))) {
    if (!pathname.startsWith("/api/")) return NextResponse.redirect(new URL("/library", request.url));
    return NextResponse.json({ error: "Only an admin can do that" }, { status: 403 });
  }
  return NextResponse.next();
}
