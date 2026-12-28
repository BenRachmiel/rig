// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { PlayerBar } from "./player-bar";

const engine = { song: { id: "1", title: "One", duration: 100 } as object | null, progress: 0, position: 0, buffered: 0 };
vi.mock("next/navigation", () => ({ usePathname: () => "/library" }));
vi.mock("@/contexts/playback-context", () => ({ usePlayback: () => engine }));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => ({ state: { annotations: {} }, end: vi.fn() }) }));
vi.mock("@/hooks/use-favorite", () => ({ useFavorite: () => [false, vi.fn()] }));
vi.mock("@/hooks/use-waveform", () => ({ useWaveform: () => ({ buffered: 0 }) }));

afterEach(() => vi.unstubAllGlobals());

it("is still there to animate away when playback ends", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<PlayerBar />));
  engine.song = null;
  await act(async () => root.render(<PlayerBar />));
  expect(container.querySelector('[aria-label="Player"]')?.textContent).toContain("One");
  act(() => root.unmount());
});
