// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { QueueItem } from "@/app/reverb/reducer";
import type { SongID3 } from "@/types/api";
import { SongList } from "./song-list";

vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => ({ state: { annotations: {} }, dispatch: vi.fn() }) }));

const start = ["One", "Two", "Three"].map((title, key) => ({ key, song: { id: title, title, artist: "A", duration: 60 } as SongID3 }));
let container: HTMLElement;
let root: Root;

function Harness() {
  const [items, setItems] = useState<QueueItem[]>(start);
  return (
    <SongList
      name="the list" items={items} current={0} onSelect={() => {}}
      onRemove={(key) => setItems(items.filter((i) => i.key !== key))}
      onMove={(key, before) => {
        const item = items.find((i) => i.key === key)!;
        const rest = items.filter((i) => i !== item);
        const at = before === null ? rest.length : rest.findIndex((i) => i.key === before);
        setItems([...rest.slice(0, at), item, ...rest.slice(at)]);
      }}
    />
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  container = document.body.appendChild(document.createElement("main"));
  root = createRoot(container);
  act(() => root.render(<Harness />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const titles = () => [...container.querySelectorAll("li .truncate:first-child")].map((e) => e.textContent);
const button = (label: string) => container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const key = (el: Element, name: string) => act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })); });

it("moves a row with the arrow keys on its handle, and says where it went", () => {
  key(button("Move Three, with the up and down arrow keys"), "ArrowUp");
  expect(titles()).toEqual(["One", "Three", "Two"]);
  expect(container.querySelector("[role=status]")?.textContent).toBe("Three, 2 of 3");
});

it("keeps the handle focused through a move, to go on with", () => {
  const handle = () => button("Move One, with the up and down arrow keys");
  act(() => handle().focus());
  key(handle(), "ArrowDown");
  key(document.activeElement!, "ArrowDown");
  expect(titles()).toEqual(["Two", "Three", "One"]);
  expect(document.activeElement).toBe(handle());
});

it("draws only what is in view of a long list", () => {
  const items = Array.from({ length: 1000 }, (_, key) => ({ key, song: start[0].song }));
  act(() => root.render(<SongList name="the list" items={items} current={-1} onSelect={() => {}} />));
  expect(container.querySelectorAll("li").length).toBeLessThan(50);
});

it("moves a dragged row to where it is let go", () => {
  HTMLElement.prototype.setPointerCapture = vi.fn();
  const handle = button("Move One, with the up and down arrow keys");
  const at = (type: string, clientY: number) => act(() => { handle.dispatchEvent(new MouseEvent(type, { bubbles: true, clientY, button: 0 })); });
  at("pointerdown", 10);
  at("pointermove", 60);
  expect(titles()).toEqual(["One", "Two", "Three"]);
  at("pointerup", 60);
  expect(titles()).toEqual(["Two", "One", "Three"]);
});

it("keeps the focus in the list when a row is removed", () => {
  act(() => button("Remove Two from the list").click());
  expect(titles()).toEqual(["One", "Three"]);
  expect(document.activeElement).toBe(button("Remove Three from the list"));
  act(() => button("Remove Three from the list").click());
  expect(document.activeElement).toBe(button("Remove One from the list"));
});

it("opens a row's menu at a long press, but not from its handle", async () => {
  const hold = async (el: Element) => {
    const touch = Object.assign(new Event("touchstart", { bubbles: true, cancelable: true }), { touches: [{ clientX: 5, clientY: 5 }] });
    await act(async () => { el.dispatchEvent(touch); });
    // Base UI's 500 ms, and some to spare
    await act(() => new Promise((done) => setTimeout(done, 550)));
  };
  await hold(button("Move Two, with the up and down arrow keys"));
  expect(document.querySelector("[role=menu]")).toBeNull();
  await hold(container.querySelector("li button")!);
  expect(document.querySelector("[role=menu]")?.getAttribute("aria-label")).toBe("One");
});

it("does not scroll the row of an open menu away on a new track", async () => {
  const items = Array.from({ length: 100 }, (_, key) => ({ key, song: start[0].song }));
  const show = (current: number) => act(async () => root.render(<SongList key="queue" queue name="the queue" items={items} current={current} onSelect={() => {}} />));
  await show(0);
  const box = container.querySelector("ol")!.parentElement!;
  await show(20);
  const before = box.scrollTop;
  expect(before).toBeGreaterThan(0);
  await act(async () => { container.querySelector("li")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
  await show(60);
  expect(box.scrollTop).toBe(before);
});
