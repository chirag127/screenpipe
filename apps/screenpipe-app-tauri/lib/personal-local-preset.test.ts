// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { describe, expect, it } from "vitest";
import { initialPersonalLocalPreset, localProxyPresetDraft, PERSONAL_PROXY_MODELS } from "./personal-local-preset";
import type { AIPreset } from "@/lib/utils/tauri";

describe("localProxyPresetDraft", () => {
  it("clears ACP executor overrides when merged into an existing draft", () => {
    const current: Partial<AIPreset> = { provider: "acp", acpAgent: { id: "custom", command: "test-agent" } };
    expect({ ...current, ...localProxyPresetDraft(current) }.acpAgent).toBeNull();
  });
  it("proposes the restricted route with the opus alias without inventing credentials", () => {
    expect(localProxyPresetDraft()).toEqual({
      provider: "custom", url: "http://127.0.0.1:8787/v1", model: "opus", apiKey: "", acpAgent: null,
    });
  });
  it("accepts exactly the opus, sonnet and haiku proxy aliases", () => {
    expect([...PERSONAL_PROXY_MODELS]).toEqual(["opus", "sonnet", "haiku"]);
  });
  it.each(["sonnet", "haiku", "opus"])("keeps an accepted alias on the same connection: %s", (model) => {
    expect(localProxyPresetDraft({ provider: "custom", url: "http://127.0.0.1:8787/v1", model }).model).toBe(model);
  });
  it.each(["legacy-model", "auto", "default", "OPUS", "opus ", "claude-opus-4", ""])("replaces a disallowed model with opus: %s", (model) => {
    expect(localProxyPresetDraft({ provider: "custom", url: "http://127.0.0.1:8787/v1", model }).model).toBe("opus");
  });
  it("does not carry an alias over from a different connection", () => {
    expect(localProxyPresetDraft({ provider: "custom", url: "https://other.example/v1", model: "haiku" }).model).toBe("opus");
  });
});

describe("local proxy credential boundaries", () => {
  it.each(["http://127.0.0.1:8787/v1", " http://127.0.0.1:8787/v1/ "])("retains a key for the same custom connection: %s", (url) => {
    expect(localProxyPresetDraft({ provider: "custom", url, apiKey: "test-only-key" }).apiKey).toBe("test-only-key");
  });
  it.each([
    { provider: "openai" as const, url: "http://127.0.0.1:8787/v1" },
    { provider: "custom" as const, url: "https://other.example/v1" },
    { provider: "custom" as const, url: "http://127.0.0.1:8787/other" },
    { provider: "custom" as const, url: "http://127.0.0.1:8788/v1" },
    { provider: "custom" as const, url: "http://127.0.0.1:8787/v1?route=other" },
    { provider: "custom" as const, url: "not a URL" },
  ])("does not transfer credentials from $provider $url", (connection) => {
    expect(localProxyPresetDraft({ ...connection, apiKey: "test-only-other-key" }).apiKey).toBe("");
  });
});

describe("initialPersonalLocalPreset", () => {
  it("canonicalizes an existing proxy preset only in the editor draft", () => {
    const preset = { id: "proxy", provider: "custom", url: " http://127.0.0.1:8787/v1/ ", model: "sonnet", apiKey: "test-only-key" } as AIPreset;
    expect(initialPersonalLocalPreset(preset, true)?.url).toBe("http://127.0.0.1:8787/v1");
    expect(initialPersonalLocalPreset(preset, true)?.model).toBe("sonnet");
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
  it("starts a personal draft on the restricted route with opus and without credentials", () => {
    expect(initialPersonalLocalPreset(undefined, true)).toEqual({
      provider: "custom", url: "http://127.0.0.1:8787/v1", model: "opus", apiKey: "", acpAgent: null,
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
