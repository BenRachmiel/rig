/** Names on disk, following README-ORGANIZING-RIPS.md in the inbox. */

/** Only a slash is replaced: the library keeps names such as "WORRY." and "What?" as they are. */
export function pathName(name: string): string {
  const clean = name.replaceAll("/", "-").replace(/[\x00-\x1f]/g, "").trim();
  if (!clean || clean === "." || clean === "..") throw new Error(`"${name}" cannot be used as a name`);
  return clean;
}

export const albumFolder = (artist: string, album: string) => `${pathName(artist)}/${pathName(album)}`;

export function trackFile(position: string, title: string, discs: number): string {
  const [disc, no] = position.split("-");
  return `${discs > 1 ? disc + "-" : ""}${no.padStart(2, "0")} - ${pathName(title)}.mp3`;
}

const YEAR = /\b(?:19|20)\d\d\b/g;

const words = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\p{M}'’]/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export const wordSet = (s: string) => new Set(words(s).split(" ").filter(Boolean));

/** Without brackets, years and punctuation, unless that is all there is ("1989"). */
function nameKey(name: string): string {
  const bare = words(name.replace(/[[(][^\])]*[\])]/g, " "));
  return words(bare.replace(YEAR, " ")) || bare || words(name);
}

/**
 * Whether a folder is named after an album. "other-year" means the name fits but gives another
 * year: a reissue, or a different album of the same name.
 */
export function namedAfter(folder: string, artist: string, album: string, year: string): "yes" | "other-year" | "no" {
  const [a, b] = [nameKey(artist), nameKey(album)];
  if (![b, `${a} ${b}`, `${b} ${a}`].includes(nameKey(folder))) return "no";
  const years = (folder.match(YEAR) ?? []).filter((y) => !album.includes(y));
  return years.length && year && !years.includes(year) ? "other-year" : "yes";
}
