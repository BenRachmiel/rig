/** What preamp says about a user. Server only. */
import { PREAMP_ADMIN_URL } from "@/lib/env";
import type { Me } from "@/types/api";

/** Ask who `headers` (from preampHeaders) name; this also creates their account. Throws without an answer. */
export async function whoami(headers: Record<string, string>): Promise<Me> {
  const res = await fetch(`${PREAMP_ADMIN_URL}/admin/whoami`, { headers });
  if (!res.ok) throw new Error(`preamp answered ${res.status}: ${await res.text()}`);
  return res.json();
}
