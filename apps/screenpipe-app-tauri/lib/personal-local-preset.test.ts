// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { describe, expect, it } from "vitest";
import { initialPersonalLocalPreset, sapAicPresetDraft } from "./personal-local-preset";
import type { AIPreset } from "@/lib/utils/tauri";

describe("sapAicPresetDraft", () => {
  it("requires an explicitly configured endpoint, model, and credentials", () => {
    expect(sapAicPresetDraft()).toEqual({
      provider: "custom", url: "", model: "", apiKey: "",
    });
  });
});

describe("initialPersonalLocalPreset", () => {
  it("starts a personal preset at Ollama without inventing an installed model", () => {
    expect(initialPersonalLocalPreset(undefined, true)).toEqual({
      provider: "native-ollama", url: "http://localhost:11434/v1", model: "",
    });
  });
  it("preserves a saved hosted preset and its default selection", () => {
    const preset = { id: "pipes", provider: "screenpipe-cloud", model: "auto", defaultPreset: true } as AIPreset;
    expect(initialPersonalLocalPreset(preset, true)).toBe(preset);
  });
  it("does not change ordinary builds", () => {
    expect(initialPersonalLocalPreset(undefined, false)).toBeUndefined();
  });
});
