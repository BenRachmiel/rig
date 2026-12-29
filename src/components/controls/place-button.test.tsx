// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PlaceButton } from "./place-button";

const router = vi.hoisted(() => ({ push: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const open = vi.fn();
let container: HTMLDivElement;
let root: Root;
let button: HTMLButtonElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("open", open);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() => root.render(<PlaceButton href="/stats" aria-current="page">Stats</PlaceButton>));
  button = container.querySelector("button")!;
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const send = (type: string, init: MouseEventInit = {}) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  act(() => { button.dispatchEvent(event); });
  return event;
};

it("is heard as a link to the current page", () => {
  expect(button.getAttribute("role")).toBe("link");
  expect(button.getAttribute("aria-current")).toBe("page");
});

it("goes there at a plain click", () => {
  send("click");
  expect(router.push).toHaveBeenCalledExactlyOnceWith("/stats");
  expect(open).not.toHaveBeenCalled();
});

it.each(["ctrlKey", "metaKey", "shiftKey"])("opens it apart at a click with %s", (key) => {
  send("click", { [key]: true });
  expect(open).toHaveBeenCalledExactlyOnceWith("/stats", "_blank", "noopener");
  expect(router.push).not.toHaveBeenCalled();
});

it("opens it apart with the middle button, which scrolls nothing", () => {
  expect(send("mousedown", { button: 1 }).defaultPrevented).toBe(true);
  send("auxclick", { button: 1 });
  expect(open).toHaveBeenCalledExactlyOnceWith("/stats", "_blank", "noopener");
  expect(router.push).not.toHaveBeenCalled();
});

it("leaves the other buttons alone", () => {
  expect(send("mousedown").defaultPrevented).toBe(false);
  send("auxclick", { button: 2 });
  expect(open).not.toHaveBeenCalled();
});

it("fetches the page ahead when pointed at or focused", () => {
  send("mouseover");
  expect(router.prefetch).toHaveBeenCalledExactlyOnceWith("/stats");
  act(() => button.focus());
  expect(router.prefetch).toHaveBeenCalledTimes(2);
});
