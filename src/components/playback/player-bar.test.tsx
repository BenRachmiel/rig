// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { useNavStore } from "@/stores/nav-store";
import { PlayerBar } from "./player-bar";

const at = vi.hoisted(() => ({ path: "/library" }));
const engine = { song: { id: "1", title: "One", artist: "AC/DC", album: "X", albumId: "a1", path: "/music/ACDC/X/01 - One.mp3", duration: 100 } as object | null, progress: 0, position: 0, buffered: 0, wantsPlay: false, pause: vi.fn() };
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useRouter: () => ({ push: () => {} }) }));
vi.mock("@/contexts/playback-context", () => ({ usePlayback: () => engine }));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => ({ state: { annotations: {}, queue: [], unshuffled: null, repeat: "off" }, end: vi.fn() }) }));
vi.mock("@/hooks/use-favorite", () => ({ useFavorite: () => [false, vi.fn()] }));
vi.mock("@/hooks/use-waveform", () => ({ useWaveform: () => ({ buffered: 0 }) }));

afterEach(() => vi.unstubAllGlobals());

it("offers pause for a track that is on its way but not yet sounding", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  engine.wantsPlay = true;
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<PlayerBar />));
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Pause"]')!.click());
  expect(engine.pause).toHaveBeenCalled();
  engine.wantsPlay = false;
  act(() => root.unmount());
});

it("leads to the full player, the album and the artist", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<PlayerBar />));
  const href = (text: string) => [...container.querySelectorAll("a")].find((a) => a.textContent === text)?.getAttribute("href");
  expect(container.querySelector('[aria-label="Open full player"]')?.getAttribute("href")).toBe("/reverb");
  expect(href("One")).toBe("/library-album/a1");
  expect(href("AC/DC")).toBe("/library/ACDC");
  act(() => root.unmount());
});

it("opens the player from the whole of the song on a phone, and steps down when the menu goes", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<PlayerBar />));
  const links = container.querySelectorAll("a");
  expect([...links].map((a) => a.getAttribute("href"))).toEqual(["/reverb"]);
  expect(links[0].textContent).toContain("OneAC/DC");
  const down = () => container.firstElementChild!.className.includes("translate-y-14");
  expect(down()).toBe(false);
  act(() => useNavStore.getState().hideMenu(true));
  expect(down()).toBe(true);
  act(() => useNavStore.getState().hideMenu(false));
  act(() => root.unmount());
});

it("makes way for the full player at once, and forgets when back that it was open", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<PlayerBar />));
  useNavStore.getState().playerOpen(true);
  at.path = "/reverb";
  await act(async () => root.render(<PlayerBar />));
  expect(container.childElementCount).toBe(0);
  expect(useNavStore.getState().playerOpened).toBe(true);
  at.path = "/library";
  await act(async () => root.render(<PlayerBar />));
  expect(useNavStore.getState().playerOpened).toBe(false);
  act(() => root.unmount());
});

it("puts the queue away on a phone when a link in it leads elsewhere", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(<PlayerBar />));
  const queue = () => container.querySelector<HTMLButtonElement>('[aria-label="Queue"]')!;
  await act(async () => queue().click());
  expect(queue().getAttribute("aria-expanded")).toBe("true");
  at.path = "/library/ACDC";
  await act(async () => root.render(<PlayerBar />));
  expect(queue().getAttribute("aria-expanded")).toBe("false");
  act(() => root.unmount());
  container.remove();
});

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
