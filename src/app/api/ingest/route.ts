import { startScan, stop, view } from "@/lib/ingest/service";
import { respond } from "./respond";

export const dynamic = "force-dynamic";

export const GET = async () => Response.json(view());

/** Scan the inbox and plan it. */
export const POST = () => respond(startScan);

/** Stop the scan or the model. */
export const DELETE = () => respond(stop);
