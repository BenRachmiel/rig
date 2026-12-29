import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";
import * as libraryApi from "@/lib/library-api";
import { reportError } from "@/lib/report-error";
import type { ScanStatus } from "@/types/api";

const SCAN_POLL_MS = 2000;

/** Preamp's scan of the library, followed while it runs. */
export function useScan(onDone: () => void) {
  const [scan, setScan] = useState<ScanStatus>({ scanning: false, count: 0 });
  const done = useEffectEvent(onDone);

  useEffect(() => {
    libraryApi.scanStatus().then(setScan, reportError("Could not read scan status"));
  }, []);

  useEffect(() => {
    if (!scan.scanning) return;
    const id = setInterval(async () => {
      const s = await libraryApi.scanStatus().catch(reportError("Could not read scan status"));
      if (!s) return;
      setScan(s);
      if (s.scanning) return;
      clearInterval(id);
      toast.success(`Scan complete — ${s.count} tracks indexed`);
      done();
    }, SCAN_POLL_MS);
    return () => clearInterval(id);
  }, [scan.scanning]);

  return { scan, start: () => libraryApi.startScan().then(setScan, reportError("Could not start a scan")) };
}
