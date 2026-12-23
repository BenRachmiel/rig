import { toast } from "sonner";

/** A rejection handler that tells the user what failed. The id keeps a polled failure to one toast. */
export const reportError = (what: string) => (e: unknown) => {
  toast.error(`${what}: ${e instanceof Error ? e.message : String(e)}`, { id: what });
};
