// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import type { AIPreset } from "@/lib/utils/tauri";

import { normalizeAiBaseUrl } from "@/lib/utils/ai-endpoint-url";

/** Model aliases the local proxy accepts in personal builds; the first is the default. */
export const PERSONAL_PROXY_MODELS = ["opus", "sonnet", "haiku"] as const;

const PERSONAL_PROXY_URL = "http://127.0.0.1:8787/v1";

function isPersonalProxyModel(model: unknown): model is (typeof PERSONAL_PROXY_MODELS)[number] {
  return (PERSONAL_PROXY_MODELS as readonly unknown[]).includes(model);
}

export function canonicalPersonalPreset(preset: Partial<AIPreset>, personal: boolean): Partial<AIPreset> {
  if (personal && preset.provider === "custom" && normalizeAiBaseUrl(preset.url) === PERSONAL_PROXY_URL) {
    return { ...preset, url: PERSONAL_PROXY_URL };
  }
  return preset;
}

export function localProxyPresetDraft(current?: Partial<AIPreset>): Partial<AIPreset> {
  const sameConnection = current?.provider === "custom" &&
    normalizeAiBaseUrl(current.url) === PERSONAL_PROXY_URL;
  return {
    provider: "custom",
    url: PERSONAL_PROXY_URL,
    model: sameConnection && isPersonalProxyModel(current.model) ? current.model : PERSONAL_PROXY_MODELS[0],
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
    : personalLocalBuild ? localProxyPresetDraft() : undefined;
}
