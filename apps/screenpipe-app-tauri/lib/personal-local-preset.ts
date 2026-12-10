// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import type { AIPreset } from "@/lib/utils/tauri";

import { normalizeAiBaseUrl } from "@/lib/utils/ai-endpoint-url";

export function canonicalPersonalPreset(preset: Partial<AIPreset>, personal: boolean): Partial<AIPreset> {
  if (personal && preset.provider === "custom" && normalizeAiBaseUrl(preset.url) === "http://127.0.0.1:8787/v1") {
    return { ...preset, url: "http://127.0.0.1:8787/v1" };
  }
  return preset;
}

export function sapAicPresetDraft(current?: Partial<AIPreset>): Partial<AIPreset> {
  const url = "http://127.0.0.1:8787/v1";
  const sameConnection = current?.provider === "custom" &&
    normalizeAiBaseUrl(current.url) === url;
  return {
    provider: "custom",
    url,
    model: "gpt-6-astra",
    apiKey: sameConnection ? current.apiKey ?? "" : "",
    acpAgent: null,
  };
}

export function initialPersonalLocalPreset(
  preset: AIPreset | undefined,
  personalLocalBuild: boolean,
): Partial<AIPreset> | undefined {
  return preset
    ? canonicalPersonalPreset(preset, personalLocalBuild)
    : personalLocalBuild ? sapAicPresetDraft() : undefined;
}
