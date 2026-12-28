import { useEffect, useState } from "react";
import { me } from "@/lib/me";
import { reportError } from "@/lib/report-error";
import type { Me } from "@/types/api";

/** The signed-in user, once known. */
export function useMe(): Me | null {
  const [answer, setAnswer] = useState<Me | null>(null);
  useEffect(() => {
    me().then(setAnswer, reportError("Could not check who is signed in"));
  }, []);
  return answer;
}

/** Whether to offer what only admins may do; no until known. The server enforces it. */
export const useIsAdmin = (): boolean => useMe()?.admin ?? false;
