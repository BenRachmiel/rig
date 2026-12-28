/** Who is asking, from the headers the sign-in proxy sets. */
import { ADMIN_USERS } from "@/lib/env";

/** The user when nothing signs anyone in, as in local development. */
const LOCAL_USER = "rig";

/**
 * The preferred username first: with OIDC, X-Forwarded-User is an opaque subject id.
 * oauth2-proxy drops any of these that the client sent itself.
 */
export function userOf(headers: Pick<Headers, "get">): string {
  return (
    headers.get("x-forwarded-preferred-username") ||
    headers.get("x-forwarded-user") ||
    headers.get("remote-user") ||
    LOCAL_USER
  );
}

export const isAdmin = (user: string) => ADMIN_USERS.length === 0 || ADMIN_USERS.includes(user);
