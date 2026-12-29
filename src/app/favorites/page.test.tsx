// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, useReducer } from "react";
import { createRoot } from "react-dom/client";
import { initialState, reverbReducer } from "@/app/reverb/reducer";
import { reverbApi } from "@/lib/reverb-api";
import type { SongID3 } from "@/types/api";
import FavoritesPage from "./page";

let session: object;
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/contexts/reverb-session-context", () => ({ useReverbSession: () => session }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Harness() {
  const [state, dispatch] = useReducer(reverbReducer, initialState);
  session = { state, dispatch, playSongs: vi.fn() };
  return <FavoritesPage />;
}

it("drops a song at once, and brings it back when that cannot be saved", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const songs = ["1", "2"].map((id) => ({ id, title: `Song ${id}`, artist: "A", duration: 60 })) as SongID3[];
  vi.spyOn(reverbApi, "getFavorites").mockResolvedValue(songs);
  let fail!: (e: Error) => void;
  vi.spyOn(reverbApi, "unstar").mockReturnValue(new Promise((_, no) => { fail = no; }));
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<Harness />));
  expect(container.querySelectorAll("li")).toHaveLength(2);
  await act(async () => container.querySelector<HTMLElement>('[aria-label="Remove Song 1 from Favorites"]')!.click());
  expect(container.querySelectorAll("li")).toHaveLength(1);
  await act(async () => fail(new Error("down")));
  expect(container.querySelectorAll("li")).toHaveLength(2);
  act(() => root.unmount());
});
