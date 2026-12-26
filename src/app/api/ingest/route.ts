import { route } from "@/lib/api-error";
import { startScan, stop, view } from "@/lib/ingest/service";

export const dynamic = "force-dynamic";

export const GET = route(() => Response.json(view()));

/** Scan the inbox and plan it. */
export const POST = route(() => {
  startScan();
  return Response.json(view());
});

/** Stop the scan or the model. */
export const DELETE = route(() => {
  stop();
  return Response.json(view());
});
