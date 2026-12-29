import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import type { IncomingMessage, ServerResponse } from "node:http";
import { CLIENT, EVERYONE, limitPublicPages, limiter, MAX_CLIENTS, RESPONSE_MS } from "./public-limit";

const PAGE = `/s/${"a".repeat(22)}`;
const PICTURE = `${PAGE}/cover/0123456789abcdef`;

/** A request as rig gets it: what the client sent, then the gateway's view of them, then oauth2-proxy's of the gateway. */
const ask = (admit: ReturnType<typeof limiter>["admit"], url: string, address = "203.0.113.1", forged = "") => {
  const request = {
    url,
    headers: { "x-forwarded-for": [forged, address, "10.0.0.1"].filter(Boolean).join(", ") },
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as IncomingMessage;
  let close = () => {};
  const answer = { status: 200, retryAfter: 0, destroyed: false, close: () => close() };
  const response = {
    writeHead: (status: number, headers: Record<string, string>) => {
      Object.assign(answer, { status, retryAfter: Number(headers["retry-after"]) });
      return response;
    },
    end: () => response,
    once: (_: string, done: () => void) => (close = done),
    destroy: () => (answer.destroyed = true),
  };
  admit(request, response as unknown as ServerResponse);
  return answer;
};
/** Asked and answered at once. */
const get = (...args: Parameters<typeof ask>) => {
  const answer = ask(...args);
  answer.close();
  return answer;
};
const address = (i: number) => `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("public limits", () => {
  it("let several visitors behind one address load a page and its pictures at once", () => {
    const { admit } = limiter();
    for (let visitor = 0; visitor < 5; visitor++) {
      const burst = [ask(admit, PAGE), ...Array.from({ length: 40 }, () => get(admit, PICTURE))];
      expect(burst.every((a) => a.status === 200)).toBe(true);
      burst[0].close();
    }
  });

  it("refuse one client that keeps going, say when to come back, and leave others alone", () => {
    const { admit } = limiter();
    const pages = CLIENT.burst / 5;
    for (let i = 0; i < pages; i++) expect(get(admit, PAGE).status).toBe(200);
    expect(get(admit, PAGE)).toMatchObject({ status: 429, retryAfter: 1 });
    expect(get(admit, PAGE, "203.0.113.2").status).toBe(200);
    vi.advanceTimersByTime(1000);
    expect(get(admit, PAGE).status).toBe(200);
  });

  it("are not dodged by forging X-Forwarded-For", () => {
    const { admit, clients } = limiter();
    const answers = Array.from({ length: CLIENT.burst }, (_, i) => get(admit, PICTURE, "203.0.113.1", address(i)));
    expect(answers.every((a) => a.status === 200)).toBe(true);
    expect(get(admit, PICTURE, "203.0.113.1", "1.2.3.4, 5.6.7.8").status).toBe(429);
    expect(clients.size).toBe(1);
  });

  it("charge a page as a page, whatever its query says", () => {
    const { admit } = limiter();
    for (let i = 0; i < CLIENT.burst / 5; i++) get(admit, `${PAGE}?x=/cover/`);
    expect(get(admit, PICTURE).status).toBe(429);
  });

  it("count an IPv6 /64 as one client", () => {
    const { admit, clients } = limiter();
    for (const a of ["2001:db8:1:2::1", "2001:db8:1:2:ffff::9", "2001:0db8:0001:0002:1:2:3:4"]) get(admit, PICTURE, a);
    get(admit, PICTURE, "2001:db8:1:3::1");
    expect([...clients.keys()]).toEqual(["2001:db8:1:2", "2001:db8:1:3"]);
  });

  it("take the sender's own address when the header is no address", () => {
    const { admit, clients } = limiter();
    get(admit, PICTURE, "x".repeat(5000));
    expect([...clients.keys()]).toEqual(["127.0.0.1"]);
  });

  it("hold a ceiling over everyone together", () => {
    const { admit } = limiter();
    for (let i = 0; i < EVERYONE.burst / 5; i++) expect(get(admit, PAGE, address(i)).status).toBe(200);
    expect(get(admit, PAGE, "203.0.113.2")).toMatchObject({ status: 503, retryAfter: 1 });
  });

  it("cap the responses open at once, per client and in all, and cut off slow readers", () => {
    const { admit } = limiter();
    const held = Array.from({ length: CLIENT.open }, () => ask(admit, PICTURE));
    expect(ask(admit, PICTURE).status).toBe(429);
    const others = Array.from({ length: EVERYONE.open - CLIENT.open }, (_, i) => ask(admit, PICTURE, address(i)));
    expect(ask(admit, PICTURE, "203.0.113.2").status).toBe(503);
    held[0].close();
    expect(ask(admit, PICTURE, "203.0.113.2").status).toBe(200);
    vi.advanceTimersByTime(RESPONSE_MS);
    expect(others[0].destroyed).toBe(true);
    expect(held[0].destroyed).toBe(false);
  });

  it("track a bounded number of clients", () => {
    const { admit, clients } = limiter();
    for (let i = 0; i < MAX_CLIENTS + 50; i++) ask(admit, PICTURE, address(i));
    expect(clients.size).toBe(MAX_CLIENTS);
    expect(clients.has(address(0))).toBe(false);
  });

  it.each(["/s/nonsense", "/%73/x", "//s/x", "/S/x", "/a/%2e%2e/s/x", "/s%2Fx", `${PAGE}?_rsc=1`])("cover %s", (url) => {
    const { admit, clients } = limiter();
    get(admit, url);
    expect(clients.size).toBe(1);
  });

  it.each(["http://[", "http://%"])("answer 400 to the target %s", (url) => {
    const { admit } = limiter();
    expect(get(admit, url).status).toBe(400);
  });

  it.each(["/", "/stats", "/api/share", "/api/reverb/getCoverArt?id=1", "/_next/static/a.js", "/shares"])(
    "leave %s alone",
    (url) => {
      const { admit, clients } = limiter();
      for (let i = 0; i < 1000; i++) expect(ask(admit, url).status).toBe(200);
      expect(clients.size).toBe(0);
    },
  );
});

describe("in front of a server", () => {
  it("answers in the app's place once a client is over", async () => {
    // The network is real; the clock stands still, so that nothing refills while a loaded machine gets through these
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ["Date"] });
    limitPublicPages();
    const app = vi.fn((_: IncomingMessage, response: ServerResponse) => void response.end("app"));
    const server = createServer(app);
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${PAGE}`;
    const statuses = [];
    for (let i = 0; i <= CLIENT.burst / 5; i++) statuses.push((await fetch(url)).status);
    const unreadable = await new Promise<number>((done, failed) =>
      request({ port: (server.address() as AddressInfo).port, path: "http://[" }, (res) => done(res.statusCode!))
        .on("error", failed)
        .end(),
    );
    server.close();
    expect(unreadable).toBe(400);
    expect(statuses.slice(-2)).toEqual([200, 429]);
    expect(app).toHaveBeenCalledTimes(CLIENT.burst / 5);
  });
});
