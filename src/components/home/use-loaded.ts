import { useEffect, useState } from "react";

/** The answer of `load`, once. `load` must be the same function from one render to the next. */
export function useLoaded<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    let current = true;
    load()
      .then((data) => current && setState({ data }))
      .catch((e: Error) => {
        console.warn("home page section not loaded", e);
        if (current) setState({ error: e.message });
      });
    return () => {
      current = false;
    };
  }, [load]);
  return state;
}
