import { PREAMP_ADMIN_URL } from "@/lib/env";
import { userOf } from "@/lib/identity";
import { headers as getHeaders } from "next/headers";

export async function remoteUserHeader(): Promise<Record<string, string>> {
  return { "remote-user": userOf(await getHeaders()) };
}

/** `user` is for work that outlives its request, where the header can no longer be read. */
export async function triggerRescan(user?: Record<string, string>): Promise<void> {
  // Not awaited by callers: the change is already on disk, and the next scan picks it up
  fetch(`${PREAMP_ADMIN_URL}/admin/scan`, {
    method: "POST",
    headers: user ?? (await remoteUserHeader()),
  }).then(
    (res) => { if (!res.ok) console.warn("rescan refused:", res.status); },
    (e) => console.warn("rescan failed:", e),
  );
}
