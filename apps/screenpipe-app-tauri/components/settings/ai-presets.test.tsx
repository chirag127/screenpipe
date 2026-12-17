// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  settings: { aiPresets: [], user: null },
  personalLocalBuild: true,
  updateSettings: vi.fn(),
  scrollIntoView: vi.fn(),
}));

// Keep the form, provider cards, validation, and inputs real; isolate storage,
// account hooks, and native/network boundaries from the user's environment.
vi.mock("@/lib/personal-local-build", () => ({ get PERSONAL_LOCAL_BUILD() { return fixtures.personalLocalBuild; } }));
vi.mock("@/lib/hooks/use-settings", () => ({
  DEFAULT_PROMPT: "",
  useSettings: () => ({ settings: fixtures.settings, updateSettings: fixtures.updateSettings }),
}));
vi.mock("@/lib/hooks/use-managed-policy", () => ({
  useManagedPolicy: () => ({ isManagedDeployment: false, policy: {} }),
}));
vi.mock("@/lib/hooks/use-team", () => ({ useTeam: () => ({ team: null }) }));
vi.mock("@/lib/hooks/use-usage-status", () => ({ useUsageStatus: () => null }));
vi.mock("@/lib/hooks/use-model-upsell-gating", () => ({ useModelUpsellGating: () => false }));
vi.mock("@/lib/acp-rollout", () => ({
  useAcpRolloutEnabled: () => false,
  useSelectableAcpAdapters: () => [],
  filterAcpPresets: (presets: unknown[]) => presets,
}));
vi.mock("@/lib/http/tauri-fetch", () => ({
  tauriFetchWithDeadline: vi.fn(async () => ({ ok: true, json: async () => ({ data: [] }) })),
}));
vi.mock("@/lib/ai-gateway-url", () => ({ fetchAiGateway: vi.fn() }));
vi.mock("@/lib/utils/tauri", () => ({ commands: {} }));
vi.mock("@/lib/utils/ai-preset-connection", () => ({ testAiPresetConnection: vi.fn() }));

import { AIPresets } from "./ai-presets";
import { testAiPresetConnection } from "@/lib/utils/ai-preset-connection";
import { tauriFetchWithDeadline } from "@/lib/http/tauri-fetch";

async function openForm() {
  render(<AIPresets />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create Your First Preset" })); });
}

async function enter(label: RegExp, value: string) {
  await act(async () => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    await vi.advanceTimersByTimeAsync(350);
  });
}

async function prepare() {
  const button = screen.getByRole("button", { name: /prepare local proxy settings/i });
  await act(async () => {
    button.focus();
    fireEvent.click(button);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  fixtures.personalLocalBuild = true;
  vi.mocked(testAiPresetConnection).mockResolvedValue({ reply: "test reply", latencyMs: 1 });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: fixtures.scrollIntoView });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("local proxy preset preparation", () => {
  it.each(["provider", "origin"])("discards a pending old %s key before preparing the local proxy", async (route) => {
    await openForm();
    if (route === "provider") {
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Claude API", exact: true })); });
    } else {
      await enter(/Custom URL/, "https://other.example/v1");
    }
    fireEvent.change(screen.getByLabelText(/API Key/), { target: { value: "test-only-stale-key" } });
    await prepare();
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(screen.getByLabelText(/API Key/)).toHaveValue("");
    const proxyRequests = vi.mocked(tauriFetchWithDeadline).mock.calls.filter(([url]) => String(url).startsWith("http://127.0.0.1:8787/"));
    expect(proxyRequests.every(([, init]) => !JSON.stringify(init?.headers).includes("test-only-stale-key"))).toBe(true);
    expect(vi.mocked(testAiPresetConnection).mock.calls.some(([preset]) => preset.url?.startsWith("http://127.0.0.1:8787/") && preset.apiKey === "test-only-stale-key")).toBe(false);
  });

  it("preserves a pending current-route key across preparation and unrelated renders", async () => {
    await openForm();
    fireEvent.change(screen.getByLabelText(/API Key/), { target: { value: "test-only-current-key" } });
    await prepare();
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(screen.getByLabelText(/API Key/)).toHaveValue("test-only-current-key");
    // Let React commit the debounced key before the diagnostics timer starts.
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(testAiPresetConnection).toHaveBeenCalledWith(expect.objectContaining({ apiKey: "test-only-current-key" }), expect.anything());
  });

  it("does not let a pending old URL overwrite preparation", async () => {
    await openForm();
    fireEvent.change(screen.getByLabelText(/Custom URL/), { target: { value: "https://other.example/v1" } });
    await prepare();
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(screen.getByLabelText(/Custom URL/)).toHaveValue("http://127.0.0.1:8787/v1");
    expect(vi.mocked(tauriFetchWithDeadline).mock.calls.some(([url]) => String(url).includes("other.example"))).toBe(false);
  });

  it("rejects a blank personal key before discovery, diagnostics, or saving", async () => {
    await openForm();
    await enter(/API Key/, "   ");
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(screen.getByRole("button", { name: "Create preset", exact: true })).toBeDisabled();
    expect(tauriFetchWithDeadline).not.toHaveBeenCalled();
    expect(testAiPresetConnection).not.toHaveBeenCalled();
  });

  it.each(["http://127.0.0.1:8787/v1", " http://127.0.0.1:8787/v1/ "])("tests and saves the canonical dispatch URL for %s", async (url) => {
    await openForm();
    await enter(/Custom URL/, url);
    await enter(/API Key/, "test-only-proxy-key");
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(testAiPresetConnection).toHaveBeenLastCalledWith(expect.objectContaining({ url: "http://127.0.0.1:8787/v1" }), expect.anything());
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create preset", exact: true })); });
    expect(fixtures.updateSettings).toHaveBeenCalledWith({ aiPresets: [expect.objectContaining({ provider: "custom", model: "opus", url: "http://127.0.0.1:8787/v1", apiKey: "test-only-proxy-key" })] });
  });

  it("keeps ordinary custom providers keyless", async () => {
    fixtures.personalLocalBuild = false;
    await openForm();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Advanced", exact: true })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Use an API key", exact: true })); });
    await enter(/Custom URL/, "http://127.0.0.1:8787/v1/");
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(screen.getByLabelText(/API Key/)).not.toBeRequired();
    expect(tauriFetchWithDeadline).toHaveBeenCalled();
  });
  it("reveals and focuses Custom URL after switching from another provider", async () => {
    await openForm();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Claude API", exact: true })); });
    expect(screen.queryByLabelText(/Custom URL/)).not.toBeInTheDocument();
    await prepare();
    const url = screen.getByLabelText(/Custom URL/);
    expect(url).toHaveValue("http://127.0.0.1:8787/v1");
    expect(url).toHaveFocus();
    expect(fixtures.scrollIntoView.mock.instances).toContain(url);
    expect(screen.getByRole("button", { name: /prepare local proxy settings/i })).toBeInTheDocument();
    expect(screen.getByText(/does not install or start/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create preset", exact: true })).toBeDisabled();
    expect(fixtures.updateSettings).not.toHaveBeenCalled();
  });

  it("describes the proxy aliases with neutral copy", async () => {
    await openForm();
    expect(screen.getByText(/A local proxy does not mean local inference/i)).toBeInTheDocument();
    expect(screen.getByText(/model opus, sonnet or haiku/i)).toBeInTheDocument();
  });

  it("retains the entered key and focuses the URL on repeated preparation of the same route", async () => {
    await openForm();
    await enter(/API Key/, "test-only-proxy-key");
    await prepare();
    expect(screen.getByLabelText(/API Key/)).toHaveValue("test-only-proxy-key");
    expect(screen.getByLabelText(/Custom URL/)).toHaveFocus();
    await prepare();
    expect(fixtures.scrollIntoView).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText(/API Key/)).toHaveValue("test-only-proxy-key");
  });

  it("does not transfer a key from a different provider", async () => {
    await openForm();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Claude API", exact: true })); });
    await enter(/API Key/, "test-only-other-provider-key");
    await prepare();
    expect(screen.getByLabelText(/API Key/)).toHaveValue("");
    expect(screen.getByLabelText(/Custom URL/)).toHaveFocus();
  });

  it("requires a successful test of the current fields before saving", async () => {
    vi.mocked(testAiPresetConnection).mockResolvedValue({ reply: "test reply", latencyMs: 1 });
    await openForm();
    await prepare();
    await enter(/API Key/, "test-only-proxy-key");
    const save = () => screen.getByRole("button", { name: "Create preset", exact: true });
    expect(save()).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(save()).toBeEnabled();
    await enter(/API Key/, "test-only-changed-key");
    expect(save()).toBeDisabled();
    expect(fixtures.updateSettings).not.toHaveBeenCalled();
  });

  it("does not transfer a key from a different custom origin", async () => {
    await openForm();
    await enter(/Custom URL/, "https://other.example/v1");
    await enter(/API Key/, "test-only-other-key");
    await prepare();
    expect(screen.getByLabelText(/API Key/)).toHaveValue("");
    expect(screen.getByLabelText(/Custom URL/)).toHaveValue("http://127.0.0.1:8787/v1");
  });
});
