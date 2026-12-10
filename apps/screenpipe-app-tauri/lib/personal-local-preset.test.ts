// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { describe, expect, it } from "vitest";
import { initialPersonalLocalPreset, sapAicPresetDraft } from "./personal-local-preset";
import type { AIPreset } from "@/lib/utils/tauri";

describe("sapAicPresetDraft", () => {
  it("clears ACP executor overrides when merged into an existing draft", () => {
    const current: Partial<AIPreset> = { provider: "acp", acpAgent: { id: "custom", command: "test-agent" } };
    expect({ ...current, ...sapAicPresetDraft(current) }.acpAgent).toBeNull();
  });
  it("proposes the restricted route without inventing credentials", () => {
    expect(sapAicPresetDraft()).toEqual({
      provider: "custom", url: "http://127.0.0.1:8787/v1", model: "gpt-6-astra", apiKey: "", acpAgent: null,
    });
  });
});

describe("SAP credential boundaries", () => {
  it.each(["http://127.0.0.1:8787/v1", " http://127.0.0.1:8787/v1/ "])("retains a key for the same custom connection: %s", (url) => {
    expect(sapAicPresetDraft({ provider: "custom", url, apiKey: "test-only-key" }).apiKey).toBe("test-only-key");
  });
  it.each([
    { provider: "openai" as const, url: "http://127.0.0.1:8787/v1" },
    { provider: "custom" as const, url: "https://other.example/v1" },
    { provider: "custom" as const, url: "http://127.0.0.1:8787/other" },
    { provider: "custom" as const, url: "http://127.0.0.1:8788/v1" },
    { provider: "custom" as const, url: "http://127.0.0.1:8787/v1?route=other" },
    { provider: "custom" as const, url: "not a URL" },
  ])("does not transfer credentials from $provider $url", (connection) => {
    expect(sapAicPresetDraft({ ...connection, apiKey: "test-only-other-key" }).apiKey).toBe("");
  });
});

describe("initialPersonalLocalPreset", () => {
  it("canonicalizes an existing SAP preset only in the editor draft", () => {
    const preset = { id: "sap", provider: "custom", url: " http://127.0.0.1:8787/v1/ ", model: "gpt-6-astra", apiKey: "test-only-key" } as AIPreset;
    expect(initialPersonalLocalPreset(preset, true)?.url).toBe("http://127.0.0.1:8787/v1");
    expect(preset.url).toBe(" http://127.0.0.1:8787/v1/ ");
    expect(initialPersonalLocalPreset(preset, false)).toBe(preset);
  });
  it.each([
    "http://localhost:8787/v1/",
    "https://127.0.0.1:8787/v1/",
    "http://127.0.0.1:8788/v1/",
    "http://user@127.0.0.1:8787/v1/",
    "http://127.0.0.1:8787/v1?x=1",
    "http://127.0.0.1:8787/v1#x",
    "http://127.0.0.1:8787/other/../v1",
  ])("does not rewrite a disallowed endpoint into the accepted route: %s", (url) => {
    const preset = { provider: "custom", url } as AIPreset;
    expect(initialPersonalLocalPreset(preset, true)?.url).toBe(url);
  });
  it("starts a personal draft on the restricted route without credentials", () => {
    expect(initialPersonalLocalPreset(undefined, true)).toEqual({
      provider: "custom", url: "http://127.0.0.1:8787/v1", model: "gpt-6-astra", apiKey: "", acpAgent: null,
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
