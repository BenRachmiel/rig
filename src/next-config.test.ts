import { describe, it, expect, vi, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { pagePath } from "@/lib/public-path";
import nextConfig from "../next.config";

const dir = mkdtempSync(path.join(tmpdir(), "rig-config-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir }));

const { closeDb, db } = await import("@/lib/db");
const { publish } = await import("@/lib/public-stats");

afterAll(() => {
  closeDb();
  rmSync(dir, { recursive: true, force: true });
});

describe("the frame exemption", () => {
  it("covers the address of a published page and no other", async () => {
    const rules = await nextConfig.headers!();
    const denies = getPathMatch(rules.find((r) => r.headers.some((h) => h.key === "X-Frame-Options"))!.source);
    const taken = { snapshot: { showWhen: false, covers: {}, photos: {}, places: {}, ranges: {} as never }, images: new Map() };
    const { token } = publish(db(), { subject: "s", id: "1" }, "Listener", taken);
    expect(denies(pagePath(token))).toBe(false);
    for (const other of ["/", "/stats", "/s/short", `${pagePath(token)}x`, `${pagePath(token)}/more`]) {
      expect(denies(other), other).not.toBe(false);
    }
  });
});
