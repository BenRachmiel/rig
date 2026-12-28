import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchMusicBrainzInTurn, nextTicket } from "./musicbrainz";

afterEach(() => vi.unstubAllGlobals());

/** Records the order of requests; the first few answers of a URL ending "busy" are 503. */
function serve(busy = 0) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return url.endsWith("busy") && busy-- > 0 ? new Response("", { status: 503 }) : Response.json({ url });
  });
  return asked;
}

describe("fetchMusicBrainzInTurn", () => {
  it("keeps a newer lookup ahead of an older one, later requests included, and background last", async () => {
    const asked = serve();
    const left = nextTicket();
    const here = nextTicket();
    const ask = (url: string, order: number) => fetchMusicBrainzInTurn(url, { order, pauseMs: 0 });
    await Promise.all([
      ask("first", left), // already on its way when the rest arrive
      ask("background", 0),
      ask("left", left),
      ask("here", here).then(() => ask("here-too", here)),
    ]);
    expect(asked).toEqual(["first", "here", "here-too", "left", "background"]);
  });

  it("waits out a busy answer, as often as it is told to", async () => {
    serve(2);
    await expect(fetchMusicBrainzInTurn("busy", { pauseMs: 0, retries: 2 })).resolves.toEqual({ url: "busy" });
    serve(2);
    await expect(fetchMusicBrainzInTurn("busy", { pauseMs: 0, retries: 1 })).rejects.toThrow("503");
  });

  it("sends nothing that was given up on", async () => {
    const asked = serve();
    await expect(fetchMusicBrainzInTurn("gone", { pauseMs: 0, signal: AbortSignal.abort() })).rejects.toThrow();
    expect(asked).toEqual([]);
  });
});
