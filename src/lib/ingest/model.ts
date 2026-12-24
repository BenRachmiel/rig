/** A streaming chat completion from an OpenAI-compatible server. Server only. */
import { LLM_API_KEY, LLM_MODEL, LLM_URL } from "@/lib/env";
import { ANSWER_SCHEMA } from "./prompt";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Thinking and answer together. */
const MAX_TOKENS = 24_000;
const TIMEOUT_MS = 10 * 60 * 1000;

export const modelConfigured = () => !!(LLM_URL && LLM_MODEL);

interface Chunk {
  error?: { message?: string };
  choices?: {
    /** LiteLLM calls the thinking reasoning_content, vLLM reasoning. */
    delta?: { content?: string | null; reasoning_content?: string | null; reasoning?: string | null };
    finish_reason?: string | null;
  }[];
}

/** The data of each server-sent event. */
async function* events(body: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const bytes of body) {
    rest += decoder.decode(bytes, { stream: true });
    const lines = rest.split(/\r?\n/);
    rest = lines.pop()!;
    for (const line of lines) if (line.startsWith("data:")) yield line.slice(5).trim();
  }
}

/** Resolves with the whole answer; the callbacks get the pieces as they come. */
export async function chat(
  messages: ChatMessage[],
  on: { thinking: (text: string) => void; output: (text: string) => void },
  signal: AbortSignal,
): Promise<string> {
  const res = await fetch(`${LLM_URL}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(LLM_API_KEY && { Authorization: `Bearer ${LLM_API_KEY}` }) },
    body: JSON.stringify({
      model: LLM_MODEL,
      messages,
      stream: true,
      max_tokens: MAX_TOKENS,
      response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: ANSWER_SCHEMA } },
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!res.ok || !res.body) throw new Error(`The model server answered ${res.status}: ${(await res.text()).slice(0, 300)}`);

  let answer = "";
  let finish: string | null = null;
  for await (const data of events(res.body as unknown as AsyncIterable<Uint8Array>)) {
    if (data === "[DONE]") break;
    const chunk = JSON.parse(data) as Chunk;
    if (chunk.error) throw new Error(`The model server failed: ${chunk.error.message}`);
    const choice = chunk.choices?.[0];
    const thinking = choice?.delta?.reasoning_content ?? choice?.delta?.reasoning;
    if (thinking) on.thinking(thinking);
    if (choice?.delta?.content) {
      answer += choice.delta.content;
      on.output(choice.delta.content);
    }
    finish = choice?.finish_reason ?? finish;
  }
  if (finish === "length") throw new Error("The model ran out of room before it finished");
  if (!finish) throw new Error("The model's answer broke off");
  return answer;
}
