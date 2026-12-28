/** The signed-in user. For the browser. */
import { readJson } from "@/lib/read-json";

export interface Me {
  username: string;
  admin: boolean;
}

const KEY = "rig-me";
let request: Promise<Me> | null = null;

/** Asked once a page load; while that fails, such as offline, the last answer. */
export function me(): Promise<Me> {
  request ??= fetch("/api/me")
    .then(async (res) => {
      const answer = await readJson<Me>(res);
      localStorage.setItem(KEY, JSON.stringify(answer));
      return answer;
    })
    .catch((e) => {
      request = null;
      const last = localStorage.getItem(KEY);
      if (last) return JSON.parse(last) as Me;
      throw e;
    });
  return request;
}
