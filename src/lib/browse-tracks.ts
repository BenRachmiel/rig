import { browse } from "@/lib/library-api";

/** The paths of every audio file in and below `dir`. */
export async function browseTracks(dir: string): Promise<string[]> {
  const { entries } = await browse(dir);
  const nested = await Promise.all(
    entries.map((e) => (e.type === "directory" ? browseTracks(e.path) : [e.path])),
  );
  return nested.flat();
}
