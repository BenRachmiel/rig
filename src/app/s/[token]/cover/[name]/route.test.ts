import { describe, it, expect, vi, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rig-image-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir }));

const { closeDb, db } = await import("@/lib/db");
const store = await import("@/lib/public-stats");
const { GET } = await import("./route");

afterAll(() => {
  closeDb();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

const of = (...pictures: string[]) => ({
  snapshot: {
    showWhen: false,
    covers: Object.fromEntries(pictures.map((p, i) => [String(i), `${p}-name`])),
    photos: {},
    places: {},
    ranges: {} as never,
  },
  images: new Map(pictures.map((p) => [`${p}-name`, { type: "image/png", bytes: Buffer.from(p) }])),
});
const publish = (subject: string, ...pictures: string[]) =>
  store.publish(db(), { subject, id: subject }, "Listener", of(...pictures)).token;
const names = (token: string) => Object.values(store.readPublic(db(), token)!.snapshot.covers);
const get = (token: string, name: string) => GET(new Request("http://rig/"), { params: Promise.resolve({ token, name }) });
const stored = () => db().prepare("SELECT count(*) AS n FROM public_image").get();

describe("GET /s/<token>/cover/<name>", () => {
  it("serves the stored bytes, cacheably, without asking anyone", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const token = publish("a", "one", "two", "one");
    expect(new Set(names(token)).size).toBe(2);
    const res = await get(token, names(token)[1]);
    expect(await res.text()).toBe("two");
    expect(Object.fromEntries(res.headers)).toMatchObject({
      "content-type": "image/png",
      "cache-control": "private, max-age=3600",
      "content-security-policy": "default-src 'none'; sandbox",
    });
    expect(upstream).not.toHaveBeenCalled();
  });

  it("is not found for another page's picture, an unknown name or an unknown page", async () => {
    const [a, b] = [publish("a", "mine"), publish("b", "theirs")];
    for (const [token, name] of [[a, names(b)[0]], [a, "0"], ["nonsense", names(a)[0]]]) {
      expect((await get(token, name)).status).toBe(404);
    }
  });

  it("replaces a page's pictures with those of its refresh", async () => {
    const token = publish("a", "old");
    const [old] = names(token);
    store.refresh(db(), "a", token, of("new"));
    expect((await get(token, old)).status).toBe(404);
    expect(await (await get(token, names(token)[0])).text()).toBe("new");
  });

  it.each([
    ["turning it off", () => store.turnOff(db(), "gone")],
    ["removing its user", () => store.removeByUser(db(), "gone")],
    ["finding a new account", () => store.dropStale(db(), "gone", "another")],
    ["an admin", (token: string) => store.removeByToken(db(), token)],
  ])("loses its pictures with the page, by %s", async (_, remove) => {
    db().exec("DELETE FROM public_stats");
    const token = publish("gone", "picture");
    const [name] = names(token);
    remove(token);
    expect((await get(token, name)).status).toBe(404);
    expect(stored()).toEqual({ n: 0 });
  });
});
