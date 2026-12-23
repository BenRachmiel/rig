import { describe, it, expect } from "vitest";
import { proxy } from "./proxy";
import { nextRequest } from "@/test-helpers";

const from = (site?: string) => {
  const request = nextRequest("http://rig/api/library/move");
  if (site) request.headers.set("sec-fetch-site", site);
  return proxy(request).status;
};

describe("proxy", () => {
  it.each(["cross-site", "same-site"])("refuses %s requests", (site) => {
    expect(from(site)).toBe(403);
  });

  it.each(["same-origin", "none", undefined])("allows %s requests", (site) => {
    expect(from(site)).toBe(200);
  });
});
