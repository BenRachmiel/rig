import { readJson } from "@/lib/read-json";

/** Another artist, with their folder when the library has them. */
export type Located = { mbid: string; name: string; why?: string; folder?: string };

export const similarTo = async (artist: string) =>
  (await readJson<{ similar: Located[] }>(await fetch(`/api/library/about/similar?${new URLSearchParams({ artist })}`))).similar;
