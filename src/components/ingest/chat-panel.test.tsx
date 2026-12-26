// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { IngestView, TranscriptEntry } from "@/lib/ingest/types";
import { ChatPanel } from "./chat-panel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const view = (entry: Partial<TranscriptEntry>): IngestView => ({
  configured: true, phase: "thinking", detail: "", error: null, revision: 1, scanned: true, albums: [], left: [], queued: 0,
  transcript: [{ id: 1, role: "model", text: "", streaming: true, ...entry }],
});
let root: Root;
let box: HTMLElement;
const show = (entry: Partial<TranscriptEntry>) => act(async () => root.render(<ChatPanel view={view(entry)} onSend={() => {}} onStop={() => {}} />));
/** jsdom has no layout, so the log gets a made-up one. */
const log = () => {
  const el = box.querySelector<HTMLElement>(".overflow-y-auto")!;
  Object.defineProperty(el, "clientHeight", { configurable: true, value: 100 });
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: 1000 });
  return el;
};
const scrollTo = (top: number) => act(async () => {
  log().scrollTop = top;
  log().dispatchEvent(new Event("scroll", { bubbles: true }));
});

beforeEach(async () => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await show({ thinking: "a" });
  log();
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});

describe("ChatPanel", () => {
  it("keeps up with new text", async () => {
    await show({ thinking: "a b" });
    expect(log().scrollTop).toBe(1000);
  });

  it("stays put once scrolled up, even a little, until back at the end", async () => {
    await scrollTo(900);
    await scrollTo(870);
    await show({ thinking: "a b" });
    expect(log().scrollTop).toBe(870);
    expect(box.textContent).toContain("Latest");
    await scrollTo(900);
    await show({ thinking: "a b c" });
    expect(log().scrollTop).toBe(1000);
  });

  it("leaves open what is being read when the answer is done", async () => {
    await scrollTo(900);
    await scrollTo(400);
    await show({ thinking: "long thought", output: "{}", text: "Done", streaming: false });
    expect(box.textContent).toContain("long thought");
  });

  it("renders Markdown, without pictures", async () => {
    await show({ thinking: "- **F1** fits\n\n![x](https://example.org/x.png)" });
    expect(box.querySelector("li strong")?.textContent).toBe("F1");
    expect(box.querySelector("img")).toBeNull();
  });

  it("marks a refused answer", async () => {
    await show({ text: "Fits perfectly", rejected: true, streaming: false });
    expect(box.textContent).toContain("Rejected, so this did not happen");
  });
});
