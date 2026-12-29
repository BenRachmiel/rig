import { readJson } from "@/lib/read-json";
import { trackRequest } from "@/stores/net-store";

/** A request to rig's own API, counted while it is out. For the browser. */
export const fetchJson = async <T = unknown>(path: string, init?: RequestInit): Promise<T> =>
  readJson<T>(await trackRequest(fetch(path, init)));
