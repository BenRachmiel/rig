// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useNavStore } from "@/stores/nav-store";
import { useMenuHiding } from "./use-menu-hiding";

const at = vi.hoisted(() => ({ path: "/library" }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path }));

const Page = () => <main ref={useMenuHiding<HTMLElement>()} />;
let root: Root;
const main = () => document.querySelector("main")!;
const hidden = () => useNavStore.getState().menuHidden;
const scroll = (...tops: number[]) => tops.map((top) => {
  main().scrollTop = top;
  main().dispatchEvent(new Event("scroll"));
  return hidden();
});

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(2000);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(500);
  at.path = "/library";
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<Page />));
  main().dispatchEvent(new Event("touchstart"));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("hides on the way down and returns on the way up", () => {
  expect(scroll(20, 100, 400, 395, 380, 370, 400)).toEqual([false, true, true, true, true, false, true]);
});

it("is there at the top and at the end, and does not take an iPhone's bounce for scrolling", () => {
  expect(scroll(300, 1490, 1500, 1560, 1500)).toEqual([true, true, false, false, false]);
  expect(scroll(1480, 1490, 40, -30, 0)).toEqual([false, false, false, false, false]);
});

it("returns with another page, and is left alone by one that scrolls to where it was", async () => {
  expect(scroll(300)).toEqual([true]);
  at.path = "/";
  await act(async () => root.render(<Page />));
  expect(hidden()).toBe(false);
  expect(scroll(0, 900)).toEqual([false, false]);
  main().dispatchEvent(new Event("touchstart"));
  expect(scroll(910, 930)).toEqual([false, true]);
});
