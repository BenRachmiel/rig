// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import { isPageShortcut, isSearchKey } from "./shortcut";

function press(html: string, init: KeyboardEventInit) {
  document.body.innerHTML = html;
  let result: boolean | undefined;
  window.addEventListener("keydown", (e) => { result = isPageShortcut(e); }, { once: true });
  (document.querySelector("[data-at]") ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init }));
  return result;
}

describe("isPageShortcut", () => {
  it("takes plain keys", () => {
    expect(press("", { key: "ArrowLeft" })).toBe(true);
    expect(press("<button data-at></button>", { key: "ArrowRight" })).toBe(true);
  });

  it.each(["altKey", "ctrlKey", "metaKey"])("leaves %s combinations to the browser", (modifier) => {
    expect(press("", { key: "ArrowLeft", [modifier]: true })).toBe(false);
  });

  it("lets Space press the focused button", () => {
    expect(press("<button data-at></button>", { key: " " })).toBe(false);
  });

  it("leaves keys typed in fields, dialogs and menus alone", () => {
    expect(press('<div role="menu"><div role="menuitem" data-at></div></div>', { key: "ArrowRight" })).toBe(false);
    expect(press("<input data-at>", { key: " " })).toBe(false);
    expect(press('<div role="dialog"><button data-at></button></div>', { key: "ArrowLeft" })).toBe(false);
  });
});

describe("isSearchKey", () => {
  afterEach(() => vi.unstubAllGlobals());
  const on = (platform: string, init: KeyboardEventInit) => {
    vi.stubGlobal("navigator", { platform });
    return isSearchKey(new KeyboardEvent("keydown", { key: "k", ...init }));
  };

  it("is Ctrl K, and Cmd K on a Mac, whose Ctrl K edits text", () => {
    expect(on("Linux x86_64", { ctrlKey: true })).toBe(true);
    expect(on("Linux x86_64", { metaKey: true })).toBe(false);
    expect(on("MacIntel", { metaKey: true })).toBe(true);
    expect(on("MacIntel", { ctrlKey: true })).toBe(false);
  });

  it("is nothing else", () => {
    expect(on("Linux x86_64", {})).toBe(false);
    expect(on("Linux x86_64", { ctrlKey: true, shiftKey: true })).toBe(false);
    expect(on("Linux x86_64", { ctrlKey: true, key: "j" })).toBe(false);
  });
});
