import { isAdmin, userOf } from "@/lib/identity";

/** Who is signed in, for the UI. What they may do is enforced in proxy.ts. */
export function GET(request: Request) {
  const username = userOf(request.headers);
  return Response.json({ username, admin: isAdmin(username) }, { headers: { "cache-control": "no-store" } });
}
