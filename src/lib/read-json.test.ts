import { describe, expect, it } from "vitest";
import { readJson } from "./read-json";

describe("readJson", () => {
  it("gives the body, or null when there is none", async () => {
    expect(await readJson(Response.json({ a: 1 }))).toEqual({ a: 1 });
    expect(await readJson(new Response(null, { status: 204 }))).toBeNull();
  });

  it("shows the route's error message", async () => {
    const res = Response.json({ error: "Invalid path" }, { status: 400 });
    await expect(readJson(res)).rejects.toMatchObject({ message: "Invalid path", status: 400, code: undefined });
  });

  it.each(["Bad gateway", '{"detail":"x"}', "null"])("falls back to the status and body for %s", async (body) => {
    await expect(readJson(new Response(body, { status: 502 }))).rejects.toThrow(`502 ${body}`);
  });

  it("reports a Subsonic failure sent as HTTP 200, with its code", async () => {
    const res = Response.json({ "subsonic-response": { status: "failed", error: { code: 70, message: "song not found" } } });
    await expect(readJson(res)).rejects.toMatchObject({ message: "song not found", status: 200, code: 70 });
  });
});
