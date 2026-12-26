import { badRequest, bodyOf, route } from "@/lib/api-error";
import { sendMessage, view } from "@/lib/ingest/service";

const MAX_LENGTH = 4000;

export const POST = route(async (request: Request) => {
  const { message } = await bodyOf(request);
  if (typeof message !== "string" || !message.trim()) throw badRequest("message required");
  if (message.length > MAX_LENGTH) throw badRequest("The message is too long");
  sendMessage(message.trim());
  return Response.json(view());
});
