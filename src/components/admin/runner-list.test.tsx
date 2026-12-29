// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { runnersApi } from "@/lib/runners-api";
import type { RunnerStatus } from "@/lib/runners/runners";
import { RunnerList } from "./runner-list";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const runner = (over: Partial<RunnerStatus>): RunnerStatus => ({
  id: "artists", name: "Artists", about: "", running: false, done: 0, total: 0, at: null, result: null, error: null, ...over,
});

it("starts a runner, follows it, and says how it went", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const list = vi.spyOn(runnersApi, "list").mockResolvedValue([runner({})]);
  const going = [runner({ running: true, done: 3, total: 1200 })];
  const start = vi.spyOn(runnersApi, "start").mockResolvedValue(going);
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<RunnerList />));
  expect(container.textContent).toContain("Never run");
  list.mockResolvedValue(going);
  await act(async () => container.querySelector<HTMLElement>('[aria-label="Run Artists"]')!.click());
  expect(start).toHaveBeenCalledExactlyOnceWith("artists", "update");
  expect(container.textContent).toContain("3 of 1,200");
  expect(container.querySelector('[aria-label="Stop Artists"]')).not.toBeNull();

  list.mockResolvedValue([runner({ at: Date.now(), result: { checked: 1200, failed: 2, firstError: "MusicBrainz returned 503" } })]);
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(container.textContent).toContain("2 failed, to be tried again next run: MusicBrainz returned 503");
  start.mockRejectedValueOnce(new Error("no token"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await act(async () => container.querySelector<HTMLElement>('[aria-label="Run Artists"]')!.click());
  expect(toastError).toHaveBeenCalled();
  act(() => root.unmount());
});

it("asks before refreshing everything", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(runnersApi, "list").mockResolvedValue([runner({})]);
  const start = vi.spyOn(runnersApi, "start").mockResolvedValue([runner({ running: true })]);
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(<RunnerList />));
  const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === text)!;
  await act(async () => button("Refresh all").click());
  await act(async () => container.querySelector<HTMLElement>('[aria-label="Run Artists"]')!.click());
  expect(start).not.toHaveBeenCalled();
  // The dialog's own button comes after the mode's
  const confirm = [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === "Refresh all") as HTMLElement;
  await act(async () => confirm.click());
  expect(start).toHaveBeenCalledExactlyOnceWith("artists", "all");
  act(() => root.unmount());
  container.remove();
});
