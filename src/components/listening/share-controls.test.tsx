// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ShareControls } from "./share-controls";

const page = { token: "t".repeat(22), name: "Me", asOf: "2026-03-04", showWhen: false };
const empty = { totals: { plays: 0 }, topArtists: [], genres: [] };
const preview = () =>
  Response.json({
    snapshot: {
      showWhen: false, covers: {}, photos: {}, places: {},
      ranges: Object.fromEntries(["7d", "30d", "90d", "1y", "all"].map((r) => [r, empty])),
    },
  });
let replies: (Response | Promise<Response>)[];
let sent: { url: string; init?: RequestInit }[];
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;
let root: Root;
const press = (name: string) =>
  act(async () => button(name).click());
const open = async () => act(async () => root.render(<ShareControls />));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  sent = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    sent.push({ url, init });
    return replies.shift()!;
  });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("ShareControls", () => {
  it("drops the link of a page that a refresh finds gone", async () => {
    replies = [
      Response.json({ page }),
      Response.json({ error: "Your stats are not public" }, { status: 404 }),
      Response.json({ page: null }),
    ];
    await act(async () => root.render(<ShareControls />));
    expect(document.querySelector("a")!.getAttribute("href")).toBe(`/s/${page.token}`);
    await press("Refresh");
    expect(document.querySelector("a")).toBeNull();
    expect(document.body.textContent).toContain("Your listening stats are private");
  });

  it("offers to retry a failed check", async () => {
    replies = [new Response("down", { status: 502 }), Response.json({ page })];
    await open();
    expect(document.querySelector('[role="alert"]')!.textContent).toContain("502 down");
    await press("Retry");
    expect(document.querySelector("a")!.textContent).toBe(page.name);
  });

  it("offers to retry a failed preview", async () => {
    replies = [Response.json({ page: null }), new Response("down", { status: 502 }), preview()];
    await open();
    await press("Publicize…");
    expect(document.querySelector('[role="alert"]')!.textContent).toContain("502 down");
    await press("Retry");
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(document.body.textContent).toContain("No plays in this range yet");
    expect(document.querySelector('[role="dialog"] h1')).toBeNull();
  });

  it("edits the page it has, under the same link, and cannot be closed while saving", async () => {
    let answer: (res: Response) => void = () => {};
    replies = [Response.json({ page }), preview(), new Promise<Response>((done) => (answer = done))];
    await open();
    await press("Edit");
    expect(document.querySelector<HTMLInputElement>("#public-name")!.value).toBe(page.name);
    await press("Save");
    expect(JSON.parse(sent.at(-1)!.init!.body as string)).toMatchObject({ name: "Me", showWhen: false, token: page.token });
    expect(document.body.textContent).toContain("Publishing");
    expect(button("Cancel").disabled).toBe(true);
    await act(async () =>
      void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
    );
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    await act(async () => answer(Response.json({ page: { ...page, name: "New" } })));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.querySelector("a")!.textContent).toBe("New");
  });

  it("closes on Escape when nothing is being sent", async () => {
    replies = [Response.json({ page }), preview()];
    await open();
    await press("Edit");
    await act(async () =>
      void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("closes the editor of a page removed elsewhere", async () => {
    replies = [
      Response.json({ page }),
      preview(),
      Response.json({ error: "Your stats are not public" }, { status: 404 }),
      Response.json({ page: null }),
    ];
    await open();
    await press("Edit");
    await press("Save");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.textContent).toContain("Your listening stats are private");
  });

  it("names the switch by its label alone", async () => {
    replies = [Response.json({ page: null }), preview()];
    await open();
    await press("Publicize…");
    const toggle = document.querySelector('[role="switch"]')!;
    const textOf = (attr: string) => document.getElementById(toggle.getAttribute(attr)!)!.textContent;
    expect(textOf("aria-labelledby")).toBe("Show when I listen");
    expect(textOf("aria-describedby")).toMatch(/^Off:/);
  });
});
