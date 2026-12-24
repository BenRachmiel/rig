// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import ReverbPage from "./page";
import { initialState } from "./reducer";

const loadAlbum = vi.fn();
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("@/contexts/playback-context", () => ({ usePlayback: () => ({ analyserNode: null }) }));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => ({ state: initialState, loadAlbum }) }));
vi.mock("@/components/reverb/clip-ui", () => ({ ClipUI: () => null }));
vi.mock("@/components/reverb/album-ui", () => ({ AlbumUI: () => null }));
vi.mock("@/components/reverb/stage", () => ({ ViewToggle: () => null }));

afterEach(() => vi.unstubAllGlobals());

it("plays the album in the URL once, leaving nothing for Back to replay", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.history.pushState(null, "", "/reverb?artist=A&album=X&track=3");
  const root = createRoot(document.createElement("div"));
  act(() => root.render(<ReverbPage />));
  expect(loadAlbum).toHaveBeenCalledExactlyOnceWith("A", "X", 2);
  expect(window.location.search).toBe("");
  act(() => root.unmount());
});
