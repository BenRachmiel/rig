// @vitest-environment jsdom
import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { useNavStore } from "@/stores/nav-store";
import { Controls } from "./controls";

const at = vi.hoisted(() => ({ path: "/library" }));
const engine = { song: { id: "1", title: "One", artist: "AC/DC", album: "X", albumId: "a1", path: "/music/ACDC/X/01 - One.mp3", duration: 100 } as object | null, progress: 0, position: 0, buffered: 0, wantsPlay: false, pause: vi.fn(), resume: vi.fn() };
const session = { state: { annotations: {}, queue: [{ key: 1, song: engine.song }], unshuffled: null, repeat: "off" }, end: vi.fn() };
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useRouter: () => ({ push: () => {}, prefetch: () => {} }) }));
vi.mock("@/hooks/use-me", () => ({ useIsAdmin: () => false }));
vi.mock("@/contexts/playback-context", () => ({ usePlayback: () => engine }));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => session }));
vi.mock("@/hooks/use-favorite", () => ({ useFavorite: () => [false, vi.fn()] }));
vi.mock("@/hooks/use-waveform", () => ({ useWaveform: () => ({ buffered: 0 }) }));

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("offers pause for a track that is on its way but not yet sounding", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  engine.wantsPlay = true;
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<Controls />));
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
  await act(async () => root.render(<Controls />));
  const href = (text: string) => [...container.querySelectorAll("a")].find((a) => a.textContent === text)?.getAttribute("href");
  expect(container.querySelector('[aria-label="Open full player"]')).not.toBeNull();
  expect([...container.querySelectorAll("button")].some((b) => b.textContent === "One")).toBe(true);
  expect(href("X")).toBe("/library-album/a1");
  expect(href("AC/DC")).toBe("/library/ACDC");
  act(() => root.unmount());
});

it("opens the player from the whole of the song on a phone, and steps down when the menu goes", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<Controls />));
  expect(container.querySelector('[aria-label="Open full player: One by AC/DC"]')?.textContent).toContain("OneAC/DC");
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
  await act(async () => root.render(<Controls />));
  useNavStore.getState().playerOpen(true);
  at.path = "/reverb";
  await act(async () => root.render(<Controls />));
  expect(container.querySelector('[aria-label="Player"]')).toBeNull();
  expect(useNavStore.getState().playerOpened).toBe(true);
  at.path = "/library";
  await act(async () => root.render(<Controls />));
  expect(useNavStore.getState().playerOpened).toBe(false);
  act(() => root.unmount());
});

it("puts the queue away on a phone when a link in it leads elsewhere", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(<Controls />));
  const queue = () => container.querySelector<HTMLButtonElement>('[aria-label="Queue"]')!;
  await act(async () => queue().click());
  expect(queue().getAttribute("aria-expanded")).toBe("true");
  at.path = "/library/ACDC";
  await act(async () => root.render(<Controls />));
  expect(queue().getAttribute("aria-expanded")).toBe("false");
  act(() => root.unmount());
  container.remove();
});

it("is still there to animate away when playback ends", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<Controls />));
  engine.song = null;
  await act(async () => root.render(<Controls />));
  expect(container.textContent).toContain("One");
  act(() => root.unmount());
});

/** The desktop's line, in the page, for its keys. */
async function desktop() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const render = () => act(async () => root.render(<Controls />));
  await render();
  const at = (label: string) => container.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  const press = (key: string, init: KeyboardEventInit = {}, target: Element = document.body) =>
    act(async () => { target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })); });
  return { container, render, at, press, leave: () => { act(() => root.unmount()); container.remove(); } };
}

it("has the places with nothing playing, and no player", async () => {
  engine.song = null;
  at.path = "/library";
  const line = await desktop();
  const places = [...line.container.querySelectorAll('nav [role="link"]')];
  expect(places.map((p) => p.textContent)).toEqual(["rig", "Home", "Library", "Reverb", "Stats", "Keys"]);
  expect(places.filter((p) => p.getAttribute("aria-current")).map((p) => p.textContent)).toEqual(["Library"]);
  expect(line.at("Play")).toBeNull();
  expect(line.at("Seek")).toBeNull();
  line.leave();
  engine.song = session.state.queue[0].song;
});

it("opens and closes the search with Ctrl K, but not from a field, and leaves it behind on another page", async () => {
  const line = await desktop();
  const field = line.container.appendChild(document.createElement("input"));
  await line.press("k", { ctrlKey: true }, field);
  expect(line.at("Search")).toBeNull();
  await line.press("k", { ctrlKey: true });
  expect(line.at("Search")).not.toBeNull();
  await line.press("k", { ctrlKey: true }, line.container.querySelector("[role=combobox]")!);
  expect(line.at("Search")).toBeNull();
  await line.press("k", { ctrlKey: true });
  at.path = "/stats";
  await line.render();
  expect(line.at("Search")).toBeNull();
  line.leave();
});

it("leaves the keys to what covers it", async () => {
  const line = await desktop();
  line.container.inert = true;
  line.container.setAttribute("inert", "");
  await line.press("k", { ctrlKey: true });
  expect(line.at("Search")).toBeNull();
  line.leave();
});

it("pauses and plays with Space, unless it is typed", async () => {
  engine.pause.mockClear();
  engine.resume.mockClear();
  const line = await desktop();
  await line.press(" ", {}, line.container.appendChild(document.createElement("input")));
  expect(engine.resume).not.toHaveBeenCalled();
  await line.press(" ");
  expect(engine.resume).toHaveBeenCalledOnce();
  engine.wantsPlay = true;
  await line.render();
  await line.press(" ");
  expect(engine.pause).toHaveBeenCalledOnce();
  engine.wantsPlay = false;
  line.leave();
});

it("raises the queue, which Escape puts away and Clear ends", async () => {
  const line = await desktop();
  const queue = () => line.container.querySelector("section");
  await act(async () => line.container.querySelector<HTMLElement>('[aria-label="Queue"]')!.click());
  expect(queue()?.textContent).toContain("1 track · 1:40");
  act(() => [...queue()!.querySelectorAll("button")].find((b) => b.textContent === "Clear")!.click());
  expect(session.end).toHaveBeenCalledOnce();
  await line.press("Escape");
  expect(queue()).toBeNull();
  line.leave();
});
