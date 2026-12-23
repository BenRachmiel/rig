/**
 * For ignoring a slow reply that a newer request has overtaken: each claim returns a check
 * that stays true until the next claim.
 */
export function createLatest() {
  let latest = 0;
  return () => {
    const id = ++latest;
    return () => id === latest;
  };
}
