// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useLibraryStore } from "@/stores/library-store";
import { useNavStore } from "@/stores/nav-store";
import { SearchPanel } from "./search-panel";

const router = vi.hoisted(() => ({ push: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/library", useRouter: () => router }));
vi.mock("next/link", () => ({ default: ({ href, onClick, ...props }: React.ComponentProps<"a">) => <a {...props} onClick={(e) => { e.preventDefault(); onClick?.(e); router.push(href); }} /> }));
vi.mock("@/hooks/use-me", () => ({ useIsAdmin: () => true }));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => ({ state: { annotations: {} } }) }));
vi.mock("@/lib/reverb-api", () => ({
  reverbApi: { getAlbumList: async () => [{ id: "r1", name: "Night Ferry", artist: "Ida Vesper" }], coverArtUrl: () => "" },
}));
vi.mock("@/lib/library-api", () => ({
  searchLibrary: async () => ({ artists: [], albums: [{ id: "a1", name: "Harbour Lights", artist: "Ida Vesper" }], songs: [] }),
}));

const onClose = vi.fn();
let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", async () => Response.json({ hits: [], indexing: false }));
  Element.prototype.scrollIntoView = () => {};
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(<SearchPanel onClose={onClose} />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const input = () => container.querySelector("input")!;
const options = () => [...container.querySelectorAll("[role=option]")];
const selected = () => container.querySelector("[aria-selected=true]")!;
const press = (key: string) => act(() => { input().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
const type = async (value: string, wait = 1000) => {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), value);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(() => vi.advanceTimersByTimeAsync(wait));
};

it("has the keyboard at once, and offers every place and what was played last", () => {
  expect(document.activeElement).toBe(input());
  expect(options().map((o) => o.querySelector("span.truncate")!.textContent)).toEqual(
    ["Home", "Library", "Reverb", "Stats", "Discover", "Admin", "Settings", "Night Ferry"],
  );
});

it("goes to a place by the arrows and Enter, around either end", () => {
  press("ArrowUp");
  expect(selected().textContent).toContain("Night Ferry");
  press("ArrowDown");
  press("ArrowDown");
  expect(input().getAttribute("aria-activedescendant")).toBe(selected().id);
  press("Enter");
  expect(router.push).toHaveBeenCalledExactlyOnceWith("/library");
  expect(onClose).toHaveBeenCalled();
});

it("matches places before the library, by how they begin", async () => {
  await type("li");
  expect(options().map((o) => o.textContent)).toEqual([
    expect.stringContaining("Library"), expect.stringContaining("Harbour Lights"), expect.stringContaining("Search for “li”"),
  ]);
  press("ArrowDown");
  press("Enter");
  expect(router.push).toHaveBeenCalledExactlyOnceWith("/library-album/a1");
});

it("hands the search on to the library", async () => {
  await type("harb");
  press("ArrowUp");
  press("Enter");
  expect(useLibraryStore.getState().query).toBe("harb");
  expect(router.push).toHaveBeenCalledExactlyOnceWith("/library");
});

it("opens nothing found by an earlier query when Enter is faster than the search", async () => {
  await type("harb");
  await type("night", 0);
  press("Enter");
  expect(router.push).toHaveBeenCalledExactlyOnceWith("/library");
  expect(useLibraryStore.getState().query).toBe("night");
});

it("opens the settings, which are no page", async () => {
  await type("sett");
  press("Enter");
  expect(useNavStore.getState().settingsOpen).toBe(true);
  expect(router.push).not.toHaveBeenCalled();
  useNavStore.getState().closeSettings();
});
