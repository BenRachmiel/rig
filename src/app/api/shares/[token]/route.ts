import { route } from "@/lib/api-error";
import { db } from "@/lib/db";
import { removeByToken } from "@/lib/public-stats";

export const DELETE = route(async (_: Request, { params }: { params: Promise<{ token: string }> }) => {
  removeByToken(db(), (await params).token);
  return new Response(null, { status: 204 });
});
