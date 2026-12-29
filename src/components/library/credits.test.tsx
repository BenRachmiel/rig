// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Credits } from "./credits";

let root: Root;
const text = () => document.body.textContent!;
const section = (label: string) => document.querySelector(`section[aria-label="${label}"]`);

async function show(body: object) {
  vi.stubGlobal("fetch", async () => Response.json(body));
  await act(async () => root.render(<Credits artist="Band" album="Debut" renewed={0} />));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

it("shows the label, date and country, also without credits", async () => {
  await show({ credits: [], edition: { date: "1997-05", country: "XW", labels: [{ name: "Parlophone", catalog: "CD 1" }] } });
  await vi.waitFor(() => expect(text()).toContain("Parlophone (CD 1)"));
  expect(text()).toMatch(/May.*1997|1997.*May/);
  expect(text()).toContain("Worldwide");
  expect(section("Credits")).toBeNull();
});

it("shows nothing at all when there is nothing to say", async () => {
  await show({ credits: [], edition: { date: "", country: "XU", labels: [] } });
  expect(text()).toBe("");
});

it("leaves out what is unknown", async () => {
  await show({ credits: [{ mbid: "a", name: "Ann", roles: ["producer"] }], edition: { date: "", country: "", labels: [] } });
  await vi.waitFor(() => expect(text()).toContain("Ann"));
  expect(section("First release")).toBeNull();
});
