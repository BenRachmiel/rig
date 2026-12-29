import { PREAMP_ADMIN_URL } from "@/lib/env";

/** Has preamp look through the files. Not to be awaited: what changed is on disk, and the next scan picks it up. */
export const askForScan = (headers: Record<string, string>): Promise<void> =>
  fetch(`${PREAMP_ADMIN_URL}/admin/scan`, { method: "POST", headers }).then(
    (res) => { if (!res.ok) console.warn("rescan refused:", res.status); },
    (e) => console.warn("rescan failed:", e),
  );
