import { useEffect, useState } from "react";
import { me } from "@/lib/me";
import { reportError } from "@/lib/report-error";

/** Whether to offer what changes the library; no until known. The server enforces it. */
export function useIsAdmin(): boolean {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    me().then((m) => setAdmin(m.admin), reportError("Could not check who is signed in"));
  }, []);
  return admin;
}
