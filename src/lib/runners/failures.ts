/** How many items a run failed on, and why the first did. Runners report them as a count or as a list. */
export function failuresOf(result: unknown): { count: number; why?: string } {
  const { failed = 0, firstError } = (result ?? {}) as { failed?: number | { error: string }[]; firstError?: string };
  return Array.isArray(failed) ? { count: failed.length, why: failed[0]?.error } : { count: failed, why: firstError };
}
