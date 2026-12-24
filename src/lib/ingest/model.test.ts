import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ LLM_URL: "http://llm/v1", LLM_API_KEY: "secret", LLM_MODEL: "m" }));
import { chat } from "./model";

afterEach(() => vi.unstubAllGlobals());

/** Sends the text in small pieces, so that events and characters are cut in awkward places. */
function serve(text: string, status = 200) {
  const bytes = new TextEncoder().encode(text);
  const body = new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
      c.close();
    },
  });
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(body, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
const event = (delta: object, finish: string | null = null) =>
  "data: " + JSON.stringify({ choices: [{ delta, finish_reason: finish }] }) + "\n\n";

const run = async () => {
  const seen = { thinking: "", output: "" };
  const answer = await chat([], { thinking: (t) => (seen.thinking += t), output: (t) => (seen.output += t) }, new AbortController().signal);
  return { answer, ...seen };
};

describe("chat", () => {
  it("keeps thinking and answer apart, under either name", async () => {
    const fetch = serve(
      event({ reasoning_content: "Hm… " }) + event({ reasoning: "ok" }) + event({ content: "Doin’ " }) + event({ content: "it" }, "stop") + "data: [DONE]\n\n",
    );
    expect(await run()).toEqual({ answer: "Doin’ it", thinking: "Hm… ok", output: "Doin’ it" });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("http://llm/v1/chat/completions");
    expect(new Headers(init!.headers).get("authorization")).toBe("Bearer secret");
  });

  it("does not pass off half an answer as a whole one", async () => {
    serve(event({ content: "{" }));
    await expect(run()).rejects.toThrow("broke off");
    serve(event({ content: "{" }, "length"));
    await expect(run()).rejects.toThrow("ran out of room");
  });

  it("reports errors, also those sent mid-stream", async () => {
    serve("no such key", 401);
    await expect(run()).rejects.toThrow("401: no such key");
    serve('data: {"error":{"message":"out of memory"}}\n\n');
    await expect(run()).rejects.toThrow("out of memory");
  });
});
