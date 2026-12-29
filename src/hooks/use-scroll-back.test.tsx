// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useScrollBack } from "./use-scroll-back";

const at = vi.hoisted(() => ({ path: "/stats" }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path }));

function Page() {
  const ref = useRef<HTMLElement>(null);
  useScrollBack(ref);
  return <main ref={ref} />;
}
let root: Root;
/** How far the page can be scrolled so far. */
let room: number;
let top: number;
const main = () => document.querySelector("main")!;
const scroll = (to: number) => {
  main().scrollTop = to;
  main().dispatchEvent(new Event("scroll"));
};
async function go(path: string, back = false) {
  window.history.replaceState(null, "", path);
  if (back) window.dispatchEvent(new PopStateEvent("popstate"));
  at.path = path;
  top = 0;
  await act(async () => root.render(<Page />));
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  room = 2000;
  vi.spyOn(Element.prototype, "scrollTop", "get").mockImplementation(() => top);
  vi.spyOn(Element.prototype, "scrollTop", "set").mockImplementation((to) => { top = Math.min(to, room); });
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await go("/stats");
  scroll(900);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("goes back to where the page was, once it is long enough again", async () => {
  await go("/reverb");
  room = 100;
  await go("/stats", true);
  expect(top).toBe(100);
  room = 2000;
  vi.advanceTimersByTime(50);
  expect(top).toBe(900);
});

it("starts at the top when the page is opened anew", async () => {
  await go("/reverb");
  await go("/stats");
  expect(top).toBe(0);
});

it("lets go as soon as the listener scrolls", async () => {
  await go("/reverb");
  room = 100;
  await go("/stats", true);
  main().dispatchEvent(new Event("touchstart"));
  room = 2000;
  vi.advanceTimersByTime(50);
  expect(top).toBe(100);
});
