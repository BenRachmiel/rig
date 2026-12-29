import { expect, it } from "vitest";
import { fewerBars } from "./waveform-bars";

it("averages bars into fewer, and makes up none", () => {
  const peaks = new Uint8Array([10, 30, 100, 200, 0]);
  expect([...fewerBars(peaks, 2)]).toEqual([20, 100]);
  expect(fewerBars(peaks, 5)).toBe(peaks);
  expect(fewerBars(peaks, 9)).toBe(peaks);
});
