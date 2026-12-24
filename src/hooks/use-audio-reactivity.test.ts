// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { useAudioReactivity } from "./use-audio-reactivity";

afterEach(() => vi.unstubAllGlobals());

const analyser = { getByteFrequencyData: (b: Uint8Array) => b.fill(255) } as unknown as AnalyserNode;

function Harness({ isPlaying }: { isPlaying: boolean }) {
  return createElement("div", { ref: useAudioReactivity(analyser, isPlaying) });
}

it("follows the audio while playing, then settles and stops asking for frames", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let frame: FrameRequestCallback | null = null;
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => { frame = f; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { frame = null; });
  const step = () => { const f = frame; frame = null; f?.(0); };

  const container = document.createElement("div");
  const root = createRoot(container);
  const energy = () => Number((container.firstChild as HTMLElement).style.getPropertyValue("--rv-energy"));

  act(() => root.render(createElement(Harness, { isPlaying: true })));
  for (let i = 0; i < 50; i++) step();
  expect(energy()).toBeGreaterThan(0.9);
  expect(frame).not.toBeNull();

  act(() => root.render(createElement(Harness, { isPlaying: false })));
  for (let i = 0; i < 200; i++) step();
  expect(energy()).toBe(0);
  expect(frame).toBeNull();
  act(() => root.unmount());
});
