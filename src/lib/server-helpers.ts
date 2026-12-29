import { preampHeaders } from "@/lib/identity";
import { askForScan } from "@/lib/preamp-scan";
import { libraryChanged } from "@/lib/runners/runners";
import { markIndexStale } from "@/lib/search/service";
import { headers as getHeaders } from "next/headers";

export async function callerHeaders(): Promise<Record<string, string>> {
  return preampHeaders(await getHeaders());
}

/** For a change to the library. `user` is for work that outlives its request, where the header can no longer be read. */
export async function triggerRescan(user?: Record<string, string>): Promise<void> {
  markIndexStale();
  libraryChanged();
  void askForScan(user ?? (await callerHeaders()));
}
