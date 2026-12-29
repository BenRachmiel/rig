// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useFullPlayer } from "./use-full-player";
import { useNavStore } from "@/stores/nav-store";

let player: ReturnType<typeof useFullPlayer>;
function Probe() {
  player = useFullPlayer();
  return null;
}
const root = createRoot(document.createElement("div"));
const address = () => window.location.pathname + window.location.search;
/** Going back takes a moment. */
const back = (go: () => void) => act(() => new Promise<void>((done) => {
  window.addEventListener("popstate", () => done(), { once: true });
  go();
}));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useNavStore.getState().showLayers({ player: false, immersive: false });
  window.history.pushState(null, "", "/library/A?album=X%20Y");
  act(() => root.render(<Probe />));
});
afterEach(() => vi.unstubAllGlobals());

it("opens over the page in its address, once, and closes by going back", async () => {
  act(() => { player.open(); player.open(); });
  expect(address()).toBe("/library/A?album=X%20Y&player");
  expect(player.isOpen).toBe(true);
  // Twice, as by a second tap before the first has gone through
  await back(() => { player.close(); player.close(); });
  expect(address()).toBe("/library/A?album=X%20Y");
  expect(player.isOpen).toBe(false);
});

it("has immersive mode on top, which goes first", async () => {
  act(() => player.open());
  act(() => player.setImmersive(true));
  expect(address()).toBe("/library/A?album=X%20Y&player&immersive");
  await back(() => player.setImmersive(false));
  expect(address()).toBe("/library/A?album=X%20Y&player");
  expect(player).toMatchObject({ isOpen: true, immersive: false });
});

it("goes back through both when nothing is left to play", async () => {
  act(() => player.open());
  act(() => player.setImmersive(true));
  await back(() => { player.setImmersive(false); player.close(); });
  await vi.waitFor(() => expect(address()).toBe("/library/A?album=X%20Y"));
});

it("stays on the page when it was come to by a link, with nothing of ours to go back to", () => {
  window.history.replaceState(null, "", "/stats?tab=library&player");
  const entries = window.history.length;
  act(() => player.close());
  expect(address()).toBe("/stats?tab=library");
  expect(window.history.length).toBe(entries);
});
