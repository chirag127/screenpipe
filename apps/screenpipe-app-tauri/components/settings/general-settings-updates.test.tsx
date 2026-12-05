// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ personal: false, update: vi.fn(), check: vi.fn(), pending: vi.fn() }));
vi.mock("@/lib/personal-local-build", () => ({ get PERSONAL_LOCAL_BUILD() { return mocks.personal; } }));
vi.mock("@/lib/hooks/use-settings", () => ({ useSettings: () => ({ settings: { autoUpdate: true, autoUpdatePipes: true }, updateSettings: mocks.update }) }));
vi.mock("@/lib/utils/tauri", () => ({ commands: { triggerUpdateCheck: mocks.check, getPendingUpdate: mocks.pending } }));
vi.mock("@tauri-apps/api/app", () => ({ getVersion: async () => "1.2.3" }));
vi.mock("@/lib/hooks/use-managed-policy", () => ({ useManagedPolicy: () => ({ isManagedDeployment: false, isSettingLocked: () => false, getManagedValue: () => undefined }) }));
vi.mock("@/lib/hooks/use-is-enterprise-build", () => ({ useEnterpriseBuildStatus: () => ({ resolved: true, isEnterprise: false }) }));
vi.mock("@/lib/hooks/use-onboarding", () => ({ useOnboarding: () => vi.fn() }));
vi.mock("@/lib/i18n/provider", () => ({ useLocalizationEnabled: () => false }));
vi.mock("@/components/language-selector", () => ({ LanguageSelector: () => null }));
vi.mock("@/components/update-banner", () => ({ UpdateBanner: () => null }));
vi.mock("@/lib/experimental-features", () => ({ useExperimentalFeaturesEnabled: () => false }));
import GeneralSettings from "./general-settings";
beforeEach(() => { vi.clearAllMocks(); mocks.personal = false; mocks.pending.mockResolvedValue({ status: "ok", data: null }); mocks.check.mockResolvedValue({ status: "ok", data: false }); });
afterEach(cleanup);
it("locks both update switches off despite saved true values and keeps the installed version", async () => {
  mocks.personal = true;
  const { container } = render(<GeneralSettings />);
  await screen.findByText("Version 1.2.3");
  for (const id of ["auto-update-toggle", "auto-update-pipes-toggle"]) {
    const toggle = container.querySelector(`#${id}`)!;
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
  }
  const check = screen.getByRole("button", { name: "Check now" });
  expect(check).toBeDisabled();
  fireEvent.click(check);
  expect(mocks.check).not.toHaveBeenCalled();
  expect(mocks.pending).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
  expect(screen.getAllByText(/maintain.*manually/i).length).toBeGreaterThan(0);
});
it("retains manual app checks and update preferences in ordinary builds", async () => {
  const { container } = render(<GeneralSettings />);
  expect(container.querySelector("#auto-update-toggle")).toHaveAttribute("aria-checked", "true");
  fireEvent.click(screen.getByRole("button", { name: "Check now" }));
  await waitFor(() => expect(mocks.check).toHaveBeenCalledTimes(1));
  fireEvent.click(container.querySelector("#auto-update-pipes-toggle")!);
  expect(mocks.update).toHaveBeenCalledWith({ autoUpdatePipes: false });
});
