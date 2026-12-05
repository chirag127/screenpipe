// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

it.each([
  ["1", true, true],
  ["1", false, false], // enterprise-build wins even with the personal env flag
  ["0", false, false],
  ["0", true, true], // native policy also wins over stale/prebuilt frontend inputs
])("uses native policy over frontend flag %s when native is %s", async (flag, native, expected) => {
  vi.stubEnv("NEXT_PUBLIC_SCREENPIPE_PERSONAL_LOCAL_BUILD", flag);
  vi.stubGlobal("__SCREENPIPE_PERSONAL_LOCAL_BUILD__", native);
  vi.resetModules();
  expect((await import("./personal-local-build")).PERSONAL_LOCAL_BUILD).toBe(expected);
});

it.each([["1", true], ["0", false]])("keeps browser-only flag %s behavior", async (flag, expected) => {
  vi.stubEnv("NEXT_PUBLIC_SCREENPIPE_PERSONAL_LOCAL_BUILD", flag);
  vi.stubGlobal("__SCREENPIPE_PERSONAL_LOCAL_BUILD__", undefined);
  vi.resetModules();
  expect((await import("./personal-local-build")).PERSONAL_LOCAL_BUILD).toBe(expected);
});
