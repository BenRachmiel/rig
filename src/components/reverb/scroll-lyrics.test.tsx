// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ScrollLyrics } from "./synced-lyrics";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LINE_HEIGHT = 100;
const BOX_HEIGHT = 400;
const lines = [
  { start: 0, value: "one" },
  { start: 1000, value: "two" },
  { start: 2000, value: "three" },
  { start: 3000, value: "" }, // an instrumental gap
  { start: 4000, value: "five" },
];

let container: HTMLDivElement;
let root: Root;
const scrolls: number[] = [];

beforeEach(() => {
  scrolls.length = 0;
  // jsdom has no layout: give every line a position from its index, and the box a height
  Object.defineProperty(HTMLElement.prototype, "offsetTop", {
    configurable: true,
    get(this: HTMLElement) {
      const index = this.getAttribute("data-line");
      return index === null ? 0 : Number(index) * LINE_HEIGHT;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return this.getAttribute("data-line") === null ? BOX_HEIGHT : LINE_HEIGHT;
    },
  });
  Element.prototype.scrollTo = vi.fn(function (this: Element, options?: ScrollToOptions | number) {
    if (typeof options === "object" && options.top !== undefined) scrolls.push(options.top);
  }) as unknown as typeof Element.prototype.scrollTo;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (active: number) => act(() => root.render(<ScrollLyrics lines={lines} active={active} onSeek={() => {}} />));
/** Where the line at `index` has to be scrolled to, to sit in the middle of the box. */
const centred = (index: number) => index * LINE_HEIGHT - BOX_HEIGHT / 2 + LINE_HEIGHT / 2;

describe("ScrollLyrics follows the sung line", () => {
  it("scrolls the sung line to the middle of the box, including when it was not the first line shown", () => {
    render(-1);
    render(1);
    expect(scrolls.at(-1)).toBe(centred(1));
    render(2);
    expect(scrolls.at(-1)).toBe(centred(2));
  });

  it("keeps following through every later line", () => {
    render(0);
    for (const active of [1, 2, 4]) {
      render(active);
      expect(scrolls.at(-1)).toBe(centred(active));
    }
  });

  it("stays put through an instrumental gap instead of jumping to the top", () => {
    render(2);
    const before = scrolls.length;
    render(3); // the gap
    expect(scrolls.slice(before).every((top) => top === centred(2))).toBe(true);
    expect(scrolls.at(-1)).not.toBe(0);
  });

  it("goes to the top before the first line", () => {
    render(-1);
    expect(scrolls.at(-1)).toBe(0);
  });
});
