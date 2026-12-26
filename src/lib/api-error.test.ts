import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, badRequest, bodyOf, failAs, route } from "./api-error";

const logged = vi.fn();
beforeEach(() => { vi.spyOn(console, "error").mockImplementation(logged.mockClear()); });
afterEach(() => vi.restoreAllMocks());

const answer = async (handler: () => Response | Promise<Response>) => {
  const res = await route(handler)();
  return [res.status, await res.json()];
};

describe("route", () => {
  it("passes on the answer and the arguments", async () => {
    const handler = route((a: number, b: number) => Response.json(a + b));
    expect(await (await handler(1, 2)).json()).toBe(3);
  });

  it("answers an ApiError with its status, without logging it", async () => {
    expect(await answer(() => { throw badRequest("file required"); })).toEqual([400, { error: "file required" }]);
    expect(logged).not.toHaveBeenCalled();
  });

  it("answers and logs anything else as a 500", async () => {
    expect(await answer(async () => { throw new Error("disk full"); })).toEqual([500, { error: "disk full" }]);
    expect(logged).toHaveBeenCalledOnce();
  });

  it("knows an ApiError from another route bundle, which has its own class", async () => {
    const foreign = Object.assign(new Error("busy"), { name: "ApiError", status: 409 });
    expect(await answer(() => { throw foreign; })).toEqual([409, { error: "busy" }]);
  });
});

describe("failAs", () => {
  it("gives a failure the status and keeps its cause", async () => {
    const cause = new Error("timed out");
    await expect(failAs(502, () => Promise.reject(cause))).rejects.toMatchObject({ status: 502, message: "timed out", cause });
    await expect(failAs(502, () => { throw cause; })).rejects.toMatchObject({ status: 502 });
  });

  it("leaves an ApiError as it is", async () => {
    const e = new ApiError("not found", 404);
    await expect(failAs(502, () => Promise.reject(e))).rejects.toBe(e);
  });
});

describe("bodyOf", () => {
  const body = (text: string) => bodyOf(new Request("http://rig/", { method: "POST", body: text }));
  it("is empty for anything but a JSON object", async () => {
    expect(await body('{"a":1}')).toEqual({ a: 1 });
    for (const text of ["", "{", "null", "3"]) expect(await body(text)).toEqual({});
  });
});
