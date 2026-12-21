import { describe, it, expect } from "vitest";
import { useSettingsStore, REVERB_VIEWS } from "./settings-store";

describe("settings-store reverbView", () => {
  it("defaults to the scope", () => {
    expect(useSettingsStore.getState().reverbView).toBe("scope");
  });

  it("accepts every declared view", () => {
    for (const v of REVERB_VIEWS) {
      useSettingsStore.getState().set("reverbView", v);
      expect(useSettingsStore.getState().reverbView).toBe(v);
    }
  });
});
