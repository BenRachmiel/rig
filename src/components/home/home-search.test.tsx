// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { HomeSearch } from "./home-search";

// What Next has got round to telling, which can be behind the address
const told = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(told.search) }));
vi.mock("@/components/library/library-search", () => ({
  LibrarySearch: ({ query, onQuery, children }: { query: string; onQuery: (q: string) => void; children: React.ReactNode }) => (
    <>
      <output>{query}</output>
      {["r", "ra"].map((q) => <button key={q} onClick={() => onQuery(q)}>{q}</button>)}
      {!query && children}
    </>
  ),
}));

let root: Root;
const render = () => act(async () => root.render(<HomeSearch><p>shelves</p></HomeSearch>));
const query = () => document.querySelector("output")!.textContent;
const type = (q: string) => act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === q)!.click());

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  told.search = "";
  window.history.replaceState(null, "", "/");
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("picks up the search in the address, as after Back from a result", async () => {
  told.search = "?q=radio+head";
  window.history.replaceState(null, "", "/?q=radio+head");
  await render();
  expect(query()).toBe("radio head");
});

it("keeps what was typed when the address is reported late", async () => {
  await render();
  await type("r");
  await type("ra");
  expect(window.location.search).toBe("?q=ra");
  told.search = "?q=r";
  await render();
  expect(query()).toBe("ra");
});

it("ends the search when Home is chosen in the menu", async () => {
  await render();
  await type("ra");
  told.search = "?q=ra";
  await render();
  told.search = "";
  window.history.replaceState(null, "", "/");
  await render();
  expect(query()).toBe("");
  expect(document.body.textContent).toContain("shelves");
});
