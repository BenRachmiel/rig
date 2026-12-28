// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { Sidebar } from "./sidebar";

// Before the imports: the settings store takes hold of the storage as it is made
const store = vi.hoisted(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  return store;
});
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/hooks/use-me", () => ({ useIsAdmin: () => false }));
vi.mock("@/hooks/use-media-query", () => ({ PHONE_QUERY: "", useMediaQuery: () => false }));

afterEach(() => vi.unstubAllGlobals());

describe("Sidebar", () => {
  it("collapses to named icons and remembers it", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    const root = createRoot(container);
    await act(async () => root.render(createElement(Sidebar)));
    const button = () => [...container.querySelectorAll("button")].find((b) => /Collapse|Expand/.test(b.textContent!))!;

    expect(button().textContent).toBe("Collapse");
    act(() => button().click());
    expect(button().textContent).toBe("Expand");
    expect(container.querySelector('a[title="Library"] span.sr-only')!.textContent).toBe("Library");
    expect(JSON.parse(store.get("rig:settings")!).state.sidebarCollapsed).toBe(true);
    act(() => root.unmount());
  });
});
