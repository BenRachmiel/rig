/** One change to the library's files at a time. Server only. */

// On globalThis, because each route may have its own copy of this module.
const g = globalThis as typeof globalThis & { __libraryTurn?: Promise<unknown> };

/** Runs `change` after those before it: two at once could replace or damage each other's files. */
export function withLibraryLock<T>(change: () => Promise<T>): Promise<T> {
  const turn = (g.__libraryTurn ?? Promise.resolve()).then(change);
  g.__libraryTurn = turn.catch(() => {});
  return turn;
}
