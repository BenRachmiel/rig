// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useSettingsStore } from "@/stores/settings-store";
import { ReverbStage, ViewToggle } from "./stage";

vi.mock("./waveform", () => ({ Oscilloscope: ({ single }: { single?: boolean }) => <i data-single={!!single} /> }));

// The persisted store writes to storage, which this environment does not provide
vi.hoisted(() => vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} }));
beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));

const container = document.createElement("div");
const root = createRoot(container);
afterEach(() => act(() => useSettingsStore.setState({ reverbView: "scope" })));

it("keeps the cover open whole when the song changes, with the new one", async () => {
  useSettingsStore.setState({ reverbView: "art" });
  const show = (coverArt: string) => act(async () => root.render(<ReverbStage analyserNode={null} isPlaying={false} coverArt={coverArt} />));
  document.body.append(container);
  await show("one");
  await act(async () => container.querySelector<HTMLElement>('[aria-label="Enlarge the cover"]')!.click());
  await show("two");
  expect(document.querySelector('[role="dialog"] img')?.getAttribute("src")).toContain("id=two");
});

describe("the single line view", () => {
  it("follows the scope in the toggle", async () => {
    await act(async () => root.render(<ViewToggle />));
    await act(async () => container.querySelector("button")!.click());
    expect(useSettingsStore.getState().reverbView).toBe("wave");
  });

  it("shows without cover art", async () => {
    useSettingsStore.setState({ reverbView: "wave" });
    await act(async () => root.render(<ReverbStage analyserNode={null} isPlaying={false} />));
    expect(container.querySelector("i")!.dataset.single).toBe("true");
  });
});
