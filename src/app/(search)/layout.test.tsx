// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { useLibraryStore } from "@/stores/library-store";
import SearchLayout from "./layout";

const at = vi.hoisted(() => ({ path: "/" }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useRouter: () => ({ push }) }));
vi.mock("@/components/home/ridge-hero", () => ({ RidgeHero: () => null }));
vi.mock("@/components/home/week-line", () => ({ WeekLine: () => null }));
vi.mock("@/components/library/library-header", () => ({ LibraryHeader: () => <h1>Library</h1> }));
vi.mock("@/components/library/search-results", () => ({ SearchResults: ({ query }: { query: string }) => <p>found for {query}</p> }));

let root: Root;
let grow: () => void;
const main = document.createElement("main");
const go = (path: string) => {
  at.path = path;
  return act(async () => root.render(<SearchLayout><p>page of {path}</p></SearchLayout>));
};
const field = () => document.querySelector("input")!;
const type = (text: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class {
    constructor(changed: () => void) { grow = changed; }
    observe() {}
    disconnect() {}
  });
  vi.clearAllMocks();
  useLibraryStore.setState({ query: "", scrollTop: 0 });
  root = createRoot(document.body.appendChild(main));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("takes a search from home to the library in the same field", async () => {
  useLibraryStore.setState({ scrollTop: 900 });
  await go("/");
  const before = field();
  before.focus();
  await type("ves");
  expect(push).toHaveBeenCalledExactlyOnceWith("/library");
  await go("/library");
  expect(field()).toBe(before);
  expect(document.activeElement).toBe(before);
  expect(field().value).toBe("ves");
  expect(main.textContent).toContain("found for ves");
  expect(main.scrollTop).toBe(0);
});

it("does not show the library's search at home", async () => {
  useLibraryStore.setState({ query: "ves" });
  await go("/library");
  expect(main.textContent).toContain("found for ves");
  await go("/");
  expect(field().value).toBe("");
  expect(main.textContent).toBe("Homepage of /");
});

it("shows the library again when the search is cleared, without leaving it", async () => {
  useLibraryStore.setState({ query: "ves" });
  await go("/library");
  await act(async () => document.querySelector<HTMLElement>('[aria-label="Clear search"]')!.click());
  expect(main.textContent).toContain("page of /library");
  expect(push).not.toHaveBeenCalled();
});

it("searches for what was typed before the page was ready", async () => {
  at.path = "/";
  act(() => root.unmount());
  main.innerHTML = renderToString(<SearchLayout><p>page of /</p></SearchLayout>);
  field().value = "ves";
  await act(async () => {
    root = hydrateRoot(main, <SearchLayout><p>page of /</p></SearchLayout>);
  });
  expect(push).toHaveBeenCalledExactlyOnceWith("/library");
  expect(useLibraryStore.getState().query).toBe("ves");
});

it("goes back to where the library was once it has loaded, unless scrolled since", async () => {
  let height = 0;
  let top = 0;
  Object.defineProperty(main, "scrollTop", { configurable: true, get: () => top, set: (v: number) => { top = Math.min(v, height); } });
  useLibraryStore.setState({ scrollTop: 700 });
  await go("/library");
  main.dispatchEvent(new Event("scroll"));
  expect(useLibraryStore.getState().scrollTop).toBe(700);
  height = 2000;
  grow();
  expect(top).toBe(700);
  await go("/");
  height = 0;
  await go("/library");
  main.dispatchEvent(new Event("wheel"));
  height = 2000;
  grow();
  expect(top).toBe(0);
  Reflect.deleteProperty(main, "scrollTop");
});

it("puts the library back to where it was scrolled", async () => {
  await go("/library");
  main.scrollTop = 300;
  main.dispatchEvent(new Event("scroll"));
  await go("/");
  expect(main.scrollTop).toBe(0);
  await go("/library");
  expect(main.scrollTop).toBe(300);
});

it("has the focus when the search was asked for elsewhere, at the top and ready to be typed over", async () => {
  useLibraryStore.setState({ query: "ves", scrollTop: 900 });
  useLibraryStore.getState().wantSearch(true);
  await go("/");
  expect(document.activeElement).toBe(field());
  await go("/library");
  expect(document.activeElement).toBe(field());
  expect([field().selectionStart, field().selectionEnd]).toEqual([0, 3]);
  expect(main.scrollTop).toBe(0);
  expect(useLibraryStore.getState().searchWanted).toBe(false);
});
