import { getState } from "@/lib/discover/service";
import { suggestClusters } from "@/lib/discover/suggest";

export async function GET() {
  return Response.json({ suggestions: suggestClusters(await getState()) });
}
