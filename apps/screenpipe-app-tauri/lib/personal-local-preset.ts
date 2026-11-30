// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import type { AIPreset } from "@/lib/utils/tauri";

export function sapAicPresetDraft(): Partial<AIPreset> {
  return { provider: "custom", url: "", model: "", apiKey: "" };
}

export function initialPersonalLocalPreset(
  preset: AIPreset | undefined,
  personalLocalBuild: boolean,
): Partial<AIPreset> | undefined {
  return preset ?? (personalLocalBuild ? {
    provider: "native-ollama",
    url: "http://localhost:11434/v1",
    model: "",
  } : undefined);
}
