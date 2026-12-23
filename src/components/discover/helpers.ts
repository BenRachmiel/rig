/**
 * Wrap a loader so only the newest call delivers its result or error; a slower, earlier one is
 * dropped instead of overwriting it.
 */
export function latestOnly<A extends unknown[], T>(
  load: (...args: A) => Promise<T>,
  done: (value: T) => void,
  failed: (error: unknown) => void,
): (...args: A) => Promise<void> {
  let newest = 0;
  return (...args) => {
    const call = ++newest;
    return load(...args).then(
      (value) => {
        if (call === newest) done(value);
      },
      (error) => {
        if (call === newest) failed(error);
      },
    );
  };
}

/** "A, B, C +2": the first few artists that led to a pick. */
export function becauseText(because: string[], shown = 3): string {
  const head = because.slice(0, shown).join(", ");
  return because.length > shown ? `${head} +${because.length - shown}` : head;
}

/** Whether saving under `name` would overwrite a cluster other than the one being edited. */
export function nameTaken(clusters: Record<string, string[]>, editing: string | null, name: string): boolean {
  const key = name.trim();
  return key !== editing && Object.hasOwn(clusters, key);
}

/**
 * The cluster map after saving `members` under `name`. `editing` is the name the cluster had when
 * it was opened (null for a new one), so a rename replaces the old entry and does not copy it.
 * Throws when the name belongs to another cluster.
 */
export function saveCluster(
  clusters: Record<string, string[]>,
  editing: string | null,
  name: string,
  members: string[],
): Record<string, string[]> {
  if (nameTaken(clusters, editing, name)) throw new Error(`A cluster named "${name.trim()}" already exists`);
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

/** "Find more" loosens the grouping by this much each time, down to a floor where groups turn arbitrary. */
const LINKAGE_STEP = 0.03;
const LINKAGE_FLOOR = 0.04;

export const nextLinkage = (used: number) => Math.max(LINKAGE_FLOOR, Math.round((used - LINKAGE_STEP) * 100) / 100);

export const atLinkageFloor = (used: number) => used <= LINKAGE_FLOOR;
