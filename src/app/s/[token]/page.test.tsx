import { describe, it, expect, vi, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

const dir = mkdtempSync(path.join(tmpdir(), "rig-public-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir }));

const { closeDb, db } = await import("@/lib/db");
const { publish, turnOff } = await import("@/lib/public-stats");
const { default: PublicPage, generateMetadata } = await import("./page");

afterAll(() => {
  closeDb();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

const user = { subject: "sub-1", id: "1" };
const snapshot = {
  showWhen: false,
  covers: { "0": `data:image/jpeg;base64,${btoa("cover")}` },
  photos: {},
  places: {},
  ranges: {} as never,
};
const props = (token: string, range?: string) => ({
  params: Promise.resolve({ token }),
  searchParams: Promise.resolve({ range }),
});

describe("/s/<token>", () => {
  it("draws the stored row without asking anyone", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const { token } = publish(db(), user, "<b>Listener", snapshot);
    const page = await PublicPage(props(token, "bogus"));
    expect(page.props).toMatchObject({ name: "<b>Listener", initialRange: undefined });
    const address = page.props.snapshot.covers["0"];
    expect(address).toMatch(new RegExp(`^/s/${token}/cover/[0-9a-f]{16}$`));
    expect(JSON.stringify(page.props)).not.toContain("base64");
    expect((await PublicPage(props(token, "1y"))).props.initialRange).toBe("1y");
    expect(renderToStaticMarkup(page)).toContain("&lt;b&gt;Listener</h1>");
    expect(await generateMetadata(props(token))).toEqual({ title: { absolute: "<b>Listener · Listening" } });
    expect(upstream).not.toHaveBeenCalled();
  });

  it("is not found once removed, like a made-up link", async () => {
    const { token } = publish(db(), user, "Listener", snapshot);
    turnOff(db(), user.subject);
    for (const gone of [token, "nonsense"]) {
      await expect(PublicPage(props(gone))).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    }
  });
});
