import { create } from "zustand";

interface NetStore {
  pending: number;
}

export const useNetStore = create<NetStore>(() => ({ pending: 0 }));

/** Counts a request as in flight until it settles, for the top loading bar. */
export function trackRequest<T>(request: Promise<T>): Promise<T> {
  useNetStore.setState((s) => ({ pending: s.pending + 1 }));
  return request.finally(() => useNetStore.setState((s) => ({ pending: s.pending - 1 })));
}
