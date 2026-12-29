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
    expect(container.textContent).toContain("2:30-0:50");
    expect(onSeek).not.toHaveBeenCalled();
    pointer("pointerup", window);
    expect(onSeek).toHaveBeenCalledExactlyOnceWith(150);
    expect(container.textContent).toContain("0:50-2:30");
  });

  it("does nothing for a press that moves nothing, or a drag the system takes over", () => {
    pointer("pointerdown", slider);
    pointer("pointerup", window);
    pointer("pointerdown", slider);
    slideTo(100);
    pointer("pointercancel", window);
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("draws the outline once there is one, and a plain line while loading", () => {
    const render = (peaks: Uint8Array | "pending" | undefined, loading = false) =>
      act(() => root.render(<SeekBar progress={0.25} duration={200} buffered={1} loading={loading} peaks={peaks} onSeek={onSeek} />));
    const waveform = () => container.querySelector("[data-waveform]")?.getAttribute("data-waveform");
    expect(waveform()).toBeUndefined();
    render("pending");
    expect(waveform()).toBe("pending");
    render(new Uint8Array([0, 255]));
    expect(waveform()).toBe("ready");
    render(new Uint8Array([0, 255]), true);
    expect(waveform()).toBeUndefined();
  });

  it("seeks at once from the keyboard", () => {
    slideTo(51);
    expect(onSeek).toHaveBeenCalledExactlyOnceWith(51);
  });

  it("tells the time under the mouse on an edge, which has no clocks", () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    act(() => root.render(<SeekBar edge progress={0.25} duration={200} buffered={1} loading={false} onSeek={onSeek} />));
    expect(container.textContent).toBe("");
    slider = container.querySelector("input")!;
    slider.getBoundingClientRect = () => ({ left: 100, width: 400 }) as DOMRect;
    const over = (pointerType: string) =>
      act(() => { slider.dispatchEvent(Object.assign(new MouseEvent("pointermove", { bubbles: true, clientX: 300 }), { pointerType })); });
    over("touch");
    expect(container.textContent).toBe("");
    over("mouse");
    expect(container.textContent).toBe("1:40");
    act(() => { slider.dispatchEvent(new MouseEvent("pointerout", { bubbles: true })); });
    expect(container.textContent).toBe("");
  });
});
