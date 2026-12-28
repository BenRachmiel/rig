/** Who is asking, from the headers the sign-in proxy sets. */

/** The user when nothing signs anyone in, as in local development. */
const LOCAL_USER = "rig";

/** Node reads header bytes as latin1, and the proxy sends UTF-8. */
const encodeUtf8 = (value: string) => encodeURIComponent(Buffer.from(value, "latin1").toString("utf8"));

/**
 * The headers that tell preamp's internal port whom a request is for. The subject
 * (X-Forwarded-User, the OIDC `sub`) identifies them; the name and address are
 * only what to show. oauth2-proxy drops any of these that the client sent itself.
 */
export function preampHeaders(headers: Pick<Headers, "get">): Record<string, string> {
  const upstream: Record<string, string> = {
    "remote-user": headers.get("x-forwarded-user") || LOCAL_USER,
  };
  const name = headers.get("x-forwarded-preferred-username");
  const email = headers.get("x-forwarded-email");
  // Encoded, since a header cannot carry every name
  if (name) upstream["remote-name"] = encodeUtf8(name);
  if (email) upstream["remote-email"] = encodeUtf8(email);
  return upstream;
}
