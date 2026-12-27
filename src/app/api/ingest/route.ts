import { route } from "@/lib/api-error";
import { startScan, stop, view } from "@/lib/ingest/service";

export const dynamic = "force-dynamic";

export const GET = route(() => Response.json(view()));

/** Scan the inbox and plan it. With `?manual` no model is asked. */
export const POST = route((request: Request) => {
  startScan({ manual: new URL(request.url).searchParams.has("manual") });
  return Response.json(view());
});

/** Stop the scan or the model. */
export const DELETE = route(() => {
  stop();
  return Response.json(view());
});
