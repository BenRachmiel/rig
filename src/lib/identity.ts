/** Who is asking, from the headers the sign-in proxy sets. */

/** The user when nothing signs anyone in, as in local development. */
const LOCAL_USER = "rig";

/**
 * The headers that tell preamp's internal port whom a request is for. The subject
 * (X-Forwarded-User, the OIDC `sub`) identifies them; the name and address are
 * only what to show. oauth2-proxy drops any of these that the client sent itself.
 */
export function preampHeaders(headers: Pick<Headers, "get">): Record<string, string> {
  const upstream: Record<string, string> = {
    "remote-user": headers.get("x-forwarded-user") || headers.get("remote-user") || LOCAL_USER,
  };
  const name = headers.get("x-forwarded-preferred-username");
  const email = headers.get("x-forwarded-email");
  // Encoded, since a header cannot carry every name
  if (name) upstream["remote-name"] = encodeURIComponent(name);
  if (email) upstream["remote-email"] = encodeURIComponent(email);
  return upstream;
}
