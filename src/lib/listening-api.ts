import type { ListeningRange, ListeningStats } from "@/lib/listening";
import { readJson } from "@/lib/read-json";
import { trackRequest } from "@/stores/net-store";

/** Minutes east of UTC, as preamp expects (the opposite sign of getTimezoneOffset). */
export const localTzMinutes = () => -new Date().getTimezoneOffset();

/** IANA name, so that plays either side of a clock change land in the right hour. */
export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The browser's clock, as preamp's parameters. */
export const clock = () => ({ tz: String(localTzMinutes()), zone: localTimeZone() });

export const listeningApi = {
  /** `user` is for admins: another user's id, or "all". */
  get: async (range: ListeningRange, tz = localTzMinutes(), zone = localTimeZone(), user?: string): Promise<ListeningStats> => {
    // `tz` is all that older preamp builds read; `zone` wins where both are understood
    const query = new URLSearchParams({ range, tz: String(tz), zone, ...(user && { user }) });
    return readJson(await trackRequest(fetch(`/api/preamp/listening?${query}`)));
  },
};
