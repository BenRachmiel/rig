/** Requests to Wikidata, Wikipedia and Commons. */
import { USER_AGENT } from "@/lib/musicbrainz";

export const WIKIDATA_ITEM = "https://www.wikidata.org/wiki/";
export const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
/** Long enough for a picture. */
const REQUEST_TIMEOUT_MS = 30_000;

/** Null on 404: nothing is there. */
export async function wikimedia(url: string): Promise<Response | null> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${new URL(url).host} returned ${res.status}`);
  return res;
}

/** An answer from one of the action APIs. */
export async function wikimediaQuery<T>(api: string, params: Record<string, string>): Promise<T> {
  const res = await wikimedia(`${api}?${new URLSearchParams({ ...params, format: "json" })}`);
  if (!res) throw new Error(`${new URL(api).host} returned 404`);
  const body = await res.json();
  // These report many failures with status 200, which must not pass for "nothing there"
  if (body.error) throw new Error(`${new URL(api).host}: ${body.error.code}`);
  return body;
}
