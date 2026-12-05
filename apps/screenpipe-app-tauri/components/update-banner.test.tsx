// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ personal: false, pending: vi.fn(), listen: vi.fn().mockResolvedValue(() => {}), restart: vi.fn(), flush: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/personal-local-build", () => ({ get PERSONAL_LOCAL_BUILD() { return mock.personal; } }));
vi.mock("@tauri-apps/api/event", () => ({ listen: mock.listen }));
vi.mock("@/lib/utils/tauri", () => ({ commands: { restartForUpdate: mock.restart, getPendingUpdate: mock.pending } }));
vi.mock("@/lib/hooks/use-settings", () => ({ flushPendingSettingsWrites: mock.flush }));
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: mock.toast }) }));

import { UpdateBanner, useUpdateBanner, useUpdateListener } from "./update-banner";

beforeEach(() => {
  vi.clearAllMocks();
  mock.personal = false;
  mock.pending.mockResolvedValue({ status: "ok", data: null });
  mock.flush.mockResolvedValue(undefined);
  mock.restart.mockResolvedValue({ status: "ok", data: "proceed" });
  useUpdateBanner.setState({ isVisible: true, updateInfo: { version: "999.0.0", body: "" }, isInstalling: false, authRequired: null });
});
afterEach(cleanup);

it("personal builds neither hydrate updates nor display stale update actions", async () => {
  mock.personal = true;
  function Listener() { useUpdateListener(); return <UpdateBanner compact />; }
  const { container } = render(<Listener />);
  await act(async () => {});
  expect(container).toBeEmptyDOMElement();
  expect(mock.listen).not.toHaveBeenCalled();
  expect(mock.pending).not.toHaveBeenCalled();
  expect(mock.restart).not.toHaveBeenCalled();
});

it("flushes settings before the native update handoff, including the recovery banner", async () => {
  let finishSave!: () => void;
  mock.flush.mockReturnValue(new Promise<void>((resolve) => { finishSave = resolve; }));
  render(<UpdateBanner compact />);
  fireEvent.click(screen.getByRole("button", { name: "Restart to update" }));
  expect(mock.restart).not.toHaveBeenCalled();
  await act(async () => finishSave());
  await waitFor(() => expect(mock.restart).toHaveBeenCalledWith(60));
  expect(screen.getByRole("button", { name: "Restarting..." })).toBeDisabled();
});

it("makes a failed native install retryable and shows its error", async () => {
  mock.restart.mockResolvedValueOnce({ status: "error", error: "installer could not start" });
  render(<UpdateBanner compact />);
  fireEvent.click(screen.getByRole("button", { name: "Restart to update" }));
  await waitFor(() => expect(mock.toast).toHaveBeenCalledWith(expect.objectContaining({ description: "installer could not start" })));
  fireEvent.click(screen.getByRole("button", { name: "Restart to update" }));
  await waitFor(() => expect(mock.restart).toHaveBeenCalledTimes(2));
});
