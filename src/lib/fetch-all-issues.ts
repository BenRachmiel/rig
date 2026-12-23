import { preampApi } from "@/lib/preamp-api";
import type { AlbumIssue, SongIssue } from "@/types/api";

const PAGE_SIZE = 50;

export async function fetchAllIssues(type: string): Promise<(AlbumIssue | SongIssue)[]> {
  const items: (AlbumIssue | SongIssue)[] = [];
  for (;;) {
    const page = await preampApi.issues(type, PAGE_SIZE, items.length);
    items.push(...(page.items as (AlbumIssue | SongIssue)[]));
    if (page.items.length === 0 || items.length >= page.total) return items;
  }
}
