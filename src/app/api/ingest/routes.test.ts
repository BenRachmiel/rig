import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextRequest } from "@/test-helpers";

const service = vi.hoisted(() => ({
  view: vi.fn(() => ({ phase: "idle" })), editAlbum: vi.fn(), useFiles: vi.fn(), startScan: vi.fn(), stop: vi.fn(), findAlbum: vi.fn(async () => [{ id: "E1" }]), pickAlbum: vi.fn(), sendMessage: vi.fn(), startImport: vi.fn(), imagePath: vi.fn(() => null),
}));
vi.mock("@/lib/ingest/service", () => service);
vi.mock("@/lib/server-helpers", () => ({ remoteUserHeader: async () => ({ "remote-user": "me" }), triggerRescan: vi.fn() }));

import { ApiError } from "@/lib/api-error";
import { triggerRescan } from "@/lib/server-helpers";
import { PATCH } from "./album/route";
import { POST as files } from "./files/route";
import { POST as scan } from "./route";
import { POST as find, PUT as pick } from "./editions/route";
import { GET as image } from "./image/route";
import { POST as approve } from "./import/route";
import { POST as message } from "./message/route";

beforeEach(() => vi.clearAllMocks());
const send = (body: unknown) => nextRequest("http://rig/api/ingest", { method: "POST", body: JSON.stringify(body) });

describe("import routes", () => {
  it("refuse bodies of the wrong shape", async () => {
    for (const [route, body] of [
      [message, {}], [message, { message: "  " }], [message, { message: "x".repeat(4001) }], [message, null],
      [find, {}], [find, { id: "F1", query: 1 }], [find, { id: "F1", query: "x".repeat(501) }], [pick, { id: "F1" }],
      [approve, { ids: ["F1"] }], [approve, { revision: 1, ids: [1] }],
      [PATCH, {}], [PATCH, { id: "F1", year: 1979 }], [PATCH, { id: "F1", titles: { T1: 1 } }], [PATCH, { id: "F1", cover: 1 }],
    ] as const) expect((await route(send(body))).status, JSON.stringify(body)).toBe(400);
    for (const action of [service.findAlbum, service.pickAlbum, service.sendMessage, service.startImport, service.editAlbum]) expect(action).not.toHaveBeenCalled();
  });

  it("pass on corrections, trimmed and without unknown fields", async () => {
    expect((await PATCH(send({ id: "F1", artist: " A ", titles: { T1: " x " }, cover: "C1", dest: "../.." }))).status).toBe(200);
    expect(service.editAlbum).toHaveBeenCalledWith("F1", { artist: "A", cover: "C1", titles: { T1: "x" } });
  });

  it("find and pick editions", async () => {
    expect(await (await find(send({ id: "F1", query: " x " }))).json()).toEqual([{ id: "E1" }]);
    await find(send({ id: "F1", query: " " }));
    expect(service.findAlbum.mock.calls).toEqual([["F1", "x"], ["F1", null]]);
    expect(await (await pick(send({ id: "F1", edition: "E1" }))).json()).toEqual({ phase: "idle" });
    expect(service.pickAlbum).toHaveBeenCalledWith("F1", "E1");
  });

  it("scan with or without the model", async () => {
    await scan(nextRequest("http://rig/api/ingest", { method: "POST" }));
    await scan(nextRequest("http://rig/api/ingest?manual", { method: "POST" }));
    expect(service.startScan.mock.calls).toEqual([[{ manual: false }], [{ manual: true }]]);
  });

  it("stage from the files", async () => {
    expect((await files(send({}))).status).toBe(400);
    expect((await files(send({ id: "F1" }))).status).toBe(200);
    expect(service.useFiles.mock.calls).toEqual([["F1"]]);
  });

  it("rescan as the user who approved", async () => {
    await approve(send({ revision: 3, ids: ["F1"] }));
    const [revision, ids, rescan] = service.startImport.mock.calls[0];
    expect([revision, ids]).toEqual([3, ["F1"]]);
    rescan();
    expect(triggerRescan).toHaveBeenCalledWith({ "remote-user": "me" });
  });

  it("say what is wrong", async () => {
    service.sendMessage.mockImplementationOnce(() => { throw new ApiError("Scan first", 409); });
    const res = await message(send({ message: "hi" }));
    expect([res.status, await res.json()]).toEqual([409, { error: "Scan first" }]);
  });

  it("have no picture for an unknown ID", async () => {
    expect((await image(nextRequest("http://rig/api/ingest/image?id=../x"))).status).toBe(404);
  });
});
