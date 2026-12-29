// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useNavStore } from "@/stores/nav-store";
import { FullPlayer } from "./full-player";

const at = vi.hoisted(() => ({ path: "/library", search: "" }));
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  usePathname: () => at.path,
  useSearchParams: () => new URLSearchParams(at.search),
  useRouter: () => ({ replace }),
}));
const session = vi.hoisted(() => ({ state: { phase: "album", queue: [], albumTrackIndex: 0 }, toClips: vi.fn() }));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => session }));
vi.mock("@/contexts/playback-context", () => ({ usePlayback: () => ({ analyserNode: null, isPlaying: false }) }));
vi.mock("./album-ui", () => ({ AlbumUI: ({ onAbandon }: { onAbandon: () => void }) => <button onClick={onAbandon}>clips</button> }));

let container: HTMLElement;
let root: Root;
const render = () => act(async () => root.render(<FullPlayer />));
const go = (path: string, search = "") => {
  Object.assign(at, { path, search });
  window.history.pushState(null, "", path + (search && `?${search}`));
  return render();
};
const player = () => container.querySelector('[aria-label="Full player"]');

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  session.state.phase = "album";
  useNavStore.getState().showLayers({ player: false, immersive: false });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("is there when the address says so", async () => {
  await go("/library");
  expect(player()).toBeNull();
  await go("/library", "player");
  expect(player()).not.toBeNull();
  expect(document.activeElement).toBe(player());
});

it("leaves the address when nothing is on, as after a reload", async () => {
  session.state.phase = "idle";
  await go("/library", "player&immersive");
  expect(player()).toBeNull();
  expect(window.location.pathname + window.location.search).toBe("/library");
});

it("takes the listener to the clips before starting them, since they end anywhere else", async () => {
  await go("/library", "player");
  act(() => container.querySelector("button")!.click());
  expect(replace).toHaveBeenCalledExactlyOnceWith("/reverb");
  expect(session.toClips).not.toHaveBeenCalled();
  await go("/reverb");
  expect(session.toClips).toHaveBeenCalledOnce();
});
