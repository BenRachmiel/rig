import { NextResponse, type NextRequest } from "next/server";

export const config = { matcher: "/api/:path*" };

/** Other sites, sibling subdomains included, get nothing from the API with the user's cookie. */
export function proxy(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  // Absent on non-browser clients, which carry no ambient cookie to abuse
  if (site === "cross-site" || site === "same-site") {
    return new NextResponse("Cross-site request refused", { status: 403 });
  }
  return NextResponse.next();
}
