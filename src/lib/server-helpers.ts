import { PREAMP_ADMIN_URL } from "@/lib/env";
import { preampHeaders } from "@/lib/identity";
import { markIndexStale } from "@/lib/search/service";
import { headers as getHeaders } from "next/headers";

export async function callerHeaders(): Promise<Record<string, string>> {
  return preampHeaders(await getHeaders());
}

/** For a change to the library. `user` is for work that outlives its request, where the header can no longer be read. */
export async function triggerRescan(user?: Record<string, string>): Promise<void> {
  markIndexStale();
  // Not awaited by callers: the change is already on disk, and the next scan picks it up
  fetch(`${PREAMP_ADMIN_URL}/admin/scan`, {
    method: "POST",
    headers: user ?? (await callerHeaders()),
  }).then(
    (res) => { if (!res.ok) console.warn("rescan refused:", res.status); },
    (e) => console.warn("rescan failed:", e),
  );
}
