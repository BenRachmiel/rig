// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { About } from "./about";

const article = { title: "Band", url: "https://en.wikipedia.org/wiki/Band", text: "A band." };
const answer = { about: { article, links: [{ label: "MusicBrainz", url: "https://musicbrainz.org/artist/1" }] }, at: 0, due: 0 };
const asked: string[] = [];
let replies: Response[];
let root: Root;
const text = () => document.body.textContent!;
const press = (name: string) =>
  act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!.click());
const render = () => act(async () => root.render(<About artist="Band" />));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string) => (asked.push(url), replies.shift()!));
  asked.length = 0;
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("About", () => {
  it("shows the article and links, and says when it updates", async () => {
    replies = [Response.json({ ...answer, due: Date.now() + 3 * 24 * 60 * 60 * 1000 - 1000 })];
    await render();
    expect(text()).toContain("A band.");
    expect(document.querySelector('a[href="https://musicbrainz.org/artist/1"]')).not.toBeNull();
    expect(document.querySelector("button[title]")!.getAttribute("title")).toBe("Updates in 3 days");
  });

  it("plays what the text names", async () => {
    replies = [Response.json({ ...answer, about: { ...answer.about, article: { ...article, text: 'It opens with "Airbag".' } } })];
    const play = vi.fn();
    await act(async () => root.render(<About artist="Band" mentions={[{ name: "Airbag", kind: "track", album: { artist: "Band", name: "OK" }, play }]} />));
    await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Play Airbag"]')!.click());
    expect(play).toHaveBeenCalled();
  });

  it("sets the article's paragraphs apart, though they come one line break apart", async () => {
    replies = [Response.json({ ...answer, about: { ...answer.about, article: { ...article, text: 'First, on "Airbag".\nSecond.\nThird.' } } })];
    await act(async () => root.render(<About artist="Band" mentions={[{ name: "Airbag", kind: "track", album: { artist: "Band", name: "OK" }, play: vi.fn() }]} />));
    expect(document.querySelectorAll("[data-paragraph-gap]")).toHaveLength(2);
    expect(document.querySelector('button[aria-label="Play Airbag"]')).not.toBeNull();
    expect(text()).toContain('First, on "Airbag".Second.Third.');
  });

  /** Stands in for layout, which jsdom lacks. */
  const tall = (height: number) => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(height);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
  };
  const fold = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Continue reading");

  it("offers to unfold only text that does not fit, however long", async () => {
    tall(100);
    replies = [Response.json({ ...answer, about: { ...answer.about, article: { ...article, text: "a ".repeat(400) } } })];
    await render();
    expect(fold()).toBeUndefined();
    tall(200);
    await act(async () => window.dispatchEvent(new Event("resize")));
    expect(fold()).toBeDefined();
  });

  it("unfolds when the keyboard reaches a name below the fold", async () => {
    tall(200);
    // As a browser does it: the text has scrolled to the name before anything hears of the focus
    vi.spyOn(HTMLElement.prototype, "scrollTop", "get").mockReturnValue(330);
    replies = [Response.json({ ...answer, about: { ...answer.about, article: { ...article, text: 'Then "Airbag".' } } })];
    await act(async () => root.render(<About artist="Band" mentions={[{ name: "Airbag", kind: "track", album: { artist: "Band", name: "OK" }, play: vi.fn() }]} />));
    await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Play Airbag"]')!.focus());
    expect(text()).toContain("Show less");
  });

  it("is only the ways elsewhere when there is no article", async () => {
    replies = [Response.json({ ...answer, about: { article: null, links: answer.about.links } })];
    await render();
    expect(document.querySelector("h2")).toBeNull();
    expect(text()).toBe("MusicBrainzUpdate");
  });

  it("updates on request", async () => {
    replies = [Response.json(answer), Response.json({ ...answer, failed: true })];
    await render();
    await press("Update");
    expect(asked[1]).toContain("refresh=1");
    expect(text()).toContain("Update failed");
    expect(text()).toContain("A band.");
  });

  it("offers a retry when nothing could be fetched", async () => {
    replies = [Response.json({ error: "busy" }, { status: 502 }), Response.json({ ...answer, about: null })];
    await render();
    await press("Retry");
    expect(text()).toBe("Update");
  });
});
