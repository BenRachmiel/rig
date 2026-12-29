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

const Line = (options: { once?: boolean; tail?: number }) => <div ref={useGlide<HTMLDivElement>(options)} />;
let root: Root;
let see: (isIntersecting: boolean) => void;
let resize: () => void;
const box = () => document.querySelector<HTMLElement>("div > div")!;

async function render({ width = 500, reduced = false, ...options }: { width?: number; reduced?: boolean; once?: boolean; tail?: number } = {}) {
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(width);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(300);
  await act(async () => root.render(<Line {...options} />));
  vi.advanceTimersByTime(3000);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class {
    constructor(private changed: () => void) { resize = changed; }
    observe() { this.changed(); }
    disconnect() {}
  });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(changed: (entries: { isIntersecting: boolean }[]) => void) { see = (isIntersecting) => changed([{ isIntersecting }]); }
    observe() {}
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

it("rests when back, if once is enough", async () => {
  await render({ once: true });
  for (const at of [0, 1]) {
    glides[at].onUpdate(glides[at].to);
    glides[at].onComplete();
    vi.advanceTimersByTime(3000);
  }
  resize();
  vi.advanceTimersByTime(60_000);
  expect(glides.map(({ from, to }) => [from, to])).toEqual([[0, 200], [200, 0]]);
});

it("waits while pointed at, and goes on from where it was scrolled to", async () => {
  await render();
  box().dispatchEvent(new Event("pointerenter"));
  expect(glides[0].stop).toHaveBeenCalled();
  vi.advanceTimersByTime(60_000);
  expect(glides).toHaveLength(1);
  box().scrollLeft = 120;
  box().dispatchEvent(new Event("pointerleave"));
  vi.advanceTimersByTime(3000);
  expect(glides[1]).toMatchObject({ from: 120, to: 200 });
});

it("waits until nothing holds it any more, whatever else happens", async () => {
  await render();
  box().dispatchEvent(new Event("focusin"));
  box().dispatchEvent(new Event("pointerenter"));
  box().dispatchEvent(new Event("pointerleave"));
  resize();
  vi.advanceTimersByTime(60_000);
  expect(glides).toHaveLength(1);
  box().dispatchEvent(new Event("focusout"));
  vi.advanceTimersByTime(3000);
  expect(glides).toHaveLength(2);
});

it("rests while off screen", async () => {
  await render();
  see(false);
  expect(glides[0].stop).toHaveBeenCalled();
  resize();
  vi.advanceTimersByTime(60_000);
  expect(glides).toHaveLength(1);
  see(true);
  vi.advanceTimersByTime(3000);
  expect(glides).toHaveLength(2);
});

it.each([["everything fits", { width: 300 }], ["only the empty end does not fit", { width: 328, tail: 28 }], ["less motion is asked for", { reduced: true }]])("stays still when %s", async (_, options) => {
  await render(options);
  expect(glides).toHaveLength(0);
});
