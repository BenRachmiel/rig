// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { isPageShortcut } from "./shortcut";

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
