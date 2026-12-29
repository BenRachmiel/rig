// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ShareControls } from "./share-controls";

const page = { token: "t".repeat(22), name: "Me", asOf: "2026-03-04", showWhen: false };
let replies: Response[];
let root: Root;
const press = (name: string) =>
  act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!.click());

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", async () => replies.shift()!);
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
});
