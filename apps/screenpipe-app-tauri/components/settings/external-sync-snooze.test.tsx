// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ExternalSyncSnooze } from "./external-sync-snooze";
import { localFetch } from "@/lib/api";
vi.mock("@/lib/api", () => ({ localFetch: vi.fn() }));
vi.mock("gt-react", () => ({ useGT: () => (text: string) => text }));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); });
it("persists a bounded snooze and resumes without triggering manual sync", async () => {
  vi.mocked(localFetch).mockImplementation(async (_path, init) => {
    const seconds = init?.body ? JSON.parse(String(init.body)).seconds : 0;
    return Response.json({ snoozed_until: seconds ? Math.floor(Date.now() / 1000) + seconds : null });
  });
  render(<ExternalSyncSnooze />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Normal automatic schedule"));
  fireEvent.click(screen.getByRole("button", { name: "Snooze for 1 hour" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Snoozed until"));
  expect(localFetch).toHaveBeenLastCalledWith("/memories/external-sync/snooze", expect.objectContaining({ method: "POST", body: '{"seconds":3600}' }));
  fireEvent.click(screen.getByRole("button", { name: "Resume now" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Normal automatic schedule"));
  expect(localFetch).toHaveBeenLastCalledWith("/memories/external-sync/snooze", expect.objectContaining({ method: "POST", body: '{"seconds":0}' }));
});
it("does not claim a failed save succeeded and recovers on the next poll", async () => {
  vi.useFakeTimers();
  vi.mocked(localFetch).mockResolvedValueOnce(Response.json({ snoozed_until: null }))
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValue(Response.json({ snoozed_until: null }));
  render(<ExternalSyncSnooze />);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  fireEvent.click(screen.getByRole("button", { name: "Snooze for 24 hours" }));
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(screen.getByRole("alert")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("unavailable");
  await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
  expect(screen.getByRole("status")).toHaveTextContent("Normal automatic schedule");
});
it("rejects malformed status and disables snooze controls", async () => {
  vi.mocked(localFetch).mockResolvedValue(Response.json({ snoozed_until: -1 }));
  render(<ExternalSyncSnooze />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("unavailable"));
  expect(screen.getByRole("button", { name: "Snooze for 1 hour" })).toBeDisabled();
});
it("keeps polling sequential and cancels on unmount", async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | undefined;
  vi.mocked(localFetch).mockImplementation((_path, init) => { signal = init?.signal as AbortSignal; return new Promise(() => {}); });
  const { unmount } = render(<ExternalSyncSnooze />);
  await act(async () => { await vi.advanceTimersByTimeAsync(90000); });
  expect(localFetch).toHaveBeenCalledTimes(1);
  expect(signal?.aborted).toBe(true);
  unmount();
  await act(async () => { await vi.advanceTimersByTimeAsync(90000); });
  expect(localFetch).toHaveBeenCalledTimes(1);
});
it("does not poll while the document is hidden", async () => {
  vi.useFakeTimers();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  render(<ExternalSyncSnooze />);
  await act(async () => { await vi.advanceTimersByTimeAsync(90000); });
  expect(localFetch).not.toHaveBeenCalled();
});
