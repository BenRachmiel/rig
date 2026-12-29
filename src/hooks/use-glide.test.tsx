// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useGlide } from "./use-glide";

const glides = vi.hoisted(() => [] as { from: number; to: number; onUpdate: (v: number) => void; onComplete: () => void; stop: () => void }[]);
vi.mock("motion/react", () => ({
  animate: (from: number, to: number, options: { onUpdate: (v: number) => void; onComplete: () => void }) => {
    const glide = { from, to, ...options, stop: vi.fn() };
    glides.push(glide);
    return glide;
  },
}));

const Line = () => <div ref={useGlide<HTMLDivElement>()} />;
let root: Root;
const box = () => document.querySelector<HTMLElement>("div > div")!;

async function render({ width = 500, reduced = false } = {}) {
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(width);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(300);
  await act(async () => root.render(<Line />));
  vi.advanceTimersByTime(3000);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class {
    constructor(private changed: () => void) {}
    observe() { this.changed(); }
    disconnect() {}
  });
  glides.length = 0;
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("goes to the end and back", async () => {
  await render();
  expect(glides.map(({ from, to }) => [from, to])).toEqual([[0, 200]]);
  glides[0].onUpdate(200);
  glides[0].onComplete();
  vi.advanceTimersByTime(3000);
  expect(glides.map(({ from, to }) => [from, to])).toEqual([[0, 200], [200, 0]]);
});

it("waits while pointed at, and goes on from where it was scrolled to", async () => {
  await render();
  box().dispatchEvent(new Event("mouseenter"));
  expect(glides[0].stop).toHaveBeenCalled();
  vi.advanceTimersByTime(60_000);
  expect(glides).toHaveLength(1);
  box().scrollLeft = 120;
  box().dispatchEvent(new Event("mouseleave"));
  vi.advanceTimersByTime(3000);
  expect(glides[1]).toMatchObject({ from: 120, to: 200 });
});

it.each([["everything fits", { width: 300 }], ["less motion is asked for", { reduced: true }]])("stays still when %s", async (_, options) => {
  await render(options);
  expect(glides).toHaveLength(0);
});
