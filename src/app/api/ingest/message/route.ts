import { sendMessage } from "@/lib/ingest/service";
import { badRequest, bodyOf, respond } from "../respond";

const MAX_LENGTH = 4000;

export async function POST(request: Request) {
  const { message } = await bodyOf(request);
  if (typeof message !== "string" || !message.trim()) return badRequest("message required");
  if (message.length > MAX_LENGTH) return badRequest("The message is too long");
  return respond(() => sendMessage(message.trim()));
}
