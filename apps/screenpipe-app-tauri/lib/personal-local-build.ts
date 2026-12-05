// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

declare global {
  var __SCREENPIPE_PERSONAL_LOCAL_BUILD__: boolean | undefined;
}

/** Native startup policy is authoritative, including for cached frontend bundles.
 * The environment fallback is only for browser-only rendering.
 * Local product policy only; never evidence of a hosted subscription. */
export const PERSONAL_LOCAL_BUILD =
  globalThis.__SCREENPIPE_PERSONAL_LOCAL_BUILD__ ??
  (process.env.NEXT_PUBLIC_SCREENPIPE_PERSONAL_LOCAL_BUILD === "1");
