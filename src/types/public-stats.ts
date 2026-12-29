import type { DashboardStats, ListeningRange } from "@/lib/listening";

/** Everything a public page can say, frozen when its owner asked. What is not here is never published. */
export interface Snapshot {
  /** Off leaves every range without its series, buckets and hours. */
  showWhen: boolean;
  /**
   * Published picture id (not preamp's) -> where to load it from. Taken as data URLs, stored as names
   * of rows in public_image, and addresses on the page. An album without art has none.
   */
  covers: Record<string, string>;
  /** Artist name -> picture id of their photo. */
  photos: Record<string, string>;
  /** Published song id -> its track/of on its disc. */
  places: Record<string, string>;
  ranges: Record<ListeningRange, DashboardStats>;
}

export const MAX_PUBLIC_NAME = 40;

/** The signed-in user's own page. */
export interface SharePage {
  token: string;
  name: string;
  /** YYYY-MM-DD on the owner's clock. */
  asOf: string;
  showWhen: boolean;
}

/** As an admin sees anyone's. */
export interface ListedPage extends SharePage {
  userId: string;
}
