// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SeekBar } from "./seek-bar";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("SeekBar", () => {
  const onSeek = vi.fn();
  let slider: HTMLInputElement;

  beforeEach(() => {
    onSeek.mockClear();
    act(() => root.render(<SeekBar progress={0.25} duration={200} buffered={1} loading={false} onSeek={onSeek} />));
    slider = container.querySelector("input")!;
  });

  /** Past React's own value setter, so that it sees a change. */
  const slideTo = (value: number) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(slider, String(value));
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const pointer = (type: string, target: EventTarget) => act(() => { target.dispatchEvent(new Event(type, { bubbles: true })); });

  it("shows where a drag is, and seeks only when it is let go", () => {
    pointer("pointerdown", slider);
    slideTo(100);
    slideTo(150);
    expect(container.textContent).toContain("2:30 / 3:20");
    expect(onSeek).not.toHaveBeenCalled();
    pointer("pointerup", window);
    expect(onSeek).toHaveBeenCalledExactlyOnceWith(150);
    expect(container.textContent).toContain("0:50 / 3:20");
  });

  it("does nothing for a press that moves nothing, or a drag the system takes over", () => {
    pointer("pointerdown", slider);
    pointer("pointerup", window);
    pointer("pointerdown", slider);
    slideTo(100);
    pointer("pointercancel", window);
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("seeks at once from the keyboard", () => {
    slideTo(51);
    expect(onSeek).toHaveBeenCalledExactlyOnceWith(51);
  });
});
