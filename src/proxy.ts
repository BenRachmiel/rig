import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isCoverPath } from "@/lib/public-path";
import { INGEST_DIR } from "@/lib/env";
import { preampHeaders } from "@/lib/identity";
import { isInside, resolveSafe } from "@/lib/safe-path";
import { THEME_SCRIPT } from "@/lib/theme-script";
import { whoami } from "@/lib/whoami";
import type { Me } from "@/types/api";

export const config = { matcher: ["/s/:path*", "/api/:path*", "/discover/:path*", "/ingest/:path*", "/library-maintenance/:path*"] };

const READS = new Set(["GET", "HEAD", "OPTIONS"]);
// Listeners get what is named here; anything else is for admins, so a new route starts out closed.
/** What any active user may change: their own stars, plays, credentials and public page. Everyone's pages are /api/shares. */
const OWN = /^\/api\/(reverb|preamp\/credentials|share)(\/|$)/;
const LISTENER_READS = /^\/api\/(reverb|share|library\/(about|browse|cover|tags|scan|search)|preamp\/(credentials|listening|playcounts|stats|scan|whoami))(\/|$)/;
const ADMIN_PAGES = /^\/(discover|ingest|library-maintenance)(\/|$)/;

const needsAdmin = (method: string, path: string) =>
  path.startsWith("/api/") ? !(READS.has(method) ? LISTENER_READS : OWN).test(path) : ADMIN_PAGES.test(path);

/** The inbox holds rips that are not part of the library, so only admins may look into it. */
function reachesInbox({ pathname, searchParams }: URL): boolean {
  if (!pathname.startsWith("/api/library/")) return false;
  const inbox = resolveSafe(INGEST_DIR);
  // Every parameter, so that one a new route names differently is covered too
  return [...searchParams.values()].some((value) => {
    const target = resolveSafe(value);
    return inbox !== null && target !== null && isInside(inbox, target);
  });
}

/** How long an answer about a user is reused, so that one disabled loses access soon. */
const REUSE_MS = 10_000;
const answers = new Map<string, { until: number; me: Promise<Me> }>();

function ask(headers: Record<string, string>): Promise<Me> {
  const key = JSON.stringify(headers);
  const known = answers.get(key);
  if (known && Date.now() < known.until) return known.me;
  const me = whoami(headers);
  answers.set(key, { until: Date.now() + REUSE_MS, me });
  // Only a yes is reused: someone just approved must get in at once
  me.then((a) => a.status !== "active" && answers.delete(key), () => answers.delete(key));
  return me;
}

const THEME_HASH = createHash("sha256").update(THEME_SCRIPT).digest("base64");
const DEV = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";

/** A public page: nothing in it may ask for anything but rig's own static files, and any site may frame it. */
function publicPage(request: NextRequest) {
  // Next reads the nonce from the request's policy and puts it on the scripts it writes
  const nonce = randomBytes(16).toString("base64");
  const policy = [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}' 'sha256-${THEME_HASH}'${DEV}`,
    // Charts and animations style elements inline, which no nonce covers
    "style-src 'self' 'unsafe-inline'",
    // data: is the empty icon
    "img-src 'self' data:",
    "font-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors *",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  response.headers.set("cache-control", "no-store");
  response.headers.set("x-robots-tag", "noindex");
  response.headers.set("referrer-policy", "no-referrer");
  return response;
}

export async function proxy(request: NextRequest) {
  // Before anything that reads who is asking: there is nobody to ask about here
  const path = request.nextUrl.pathname;
  // A page's pictures set their own headers, and may be kept
  if (path.startsWith("/s/")) return isCoverPath(path) ? NextResponse.next() : publicPage(request);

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
  if (!me.admin && (needsAdmin(request.method, pathname) || reachesInbox(request.nextUrl))) {
    return refuse("Only an admin can do that", 403);
  }
  return NextResponse.next();
}
