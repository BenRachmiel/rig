/** "A, B, C +2": the first few artists that led to a pick. */
export function becauseText(because: string[], shown = 3): string {
  const head = because.slice(0, shown).join(", ");
  return because.length > shown ? `${head} +${because.length - shown}` : head;
}

/**
 * The cluster map after saving `members` under `name`. `editing` is the name the cluster had when
 * it was opened (null for a new one), so a rename replaces the old entry and does not copy it.
 */
export function saveCluster(
  clusters: Record<string, string[]>,
  editing: string | null,
  name: string,
  members: string[],
): Record<string, string[]> {
  const next = { ...clusters };
  if (editing !== null) delete next[editing];
  next[name.trim()] = members;
  return next;
}

export function deleteCluster(clusters: Record<string, string[]>, name: string): Record<string, string[]> {
  const next = { ...clusters };
  delete next[name];
  return next;
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** A MusicBrainz ID from pasted text: a bare ID or any URL that contains one. Null when there is none. */
export function parseMbid(text: string): string | null {
  return text.match(UUID)?.[0].toLowerCase() ?? null;
}
