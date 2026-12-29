// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Enlarge } from "./enlarge";

afterEach(() => vi.unstubAllGlobals());

it("opens the whole picture, and closes on a tap anywhere", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<Enlarge src="/big.jpg" title="Ida Vesper"><span>small</span></Enlarge>));
  expect(document.querySelector("img")).toBeNull();
  await act(async () => document.querySelector<HTMLElement>('[aria-label="Enlarge Ida Vesper"]')!.click());
  expect(document.querySelector("img")?.getAttribute("src")).toBe("/big.jpg");
  await act(async () => document.querySelector<HTMLElement>('[aria-label="Close"]')!.click());
  expect(document.querySelector("img")).toBeNull();
  act(() => root.unmount());
});
