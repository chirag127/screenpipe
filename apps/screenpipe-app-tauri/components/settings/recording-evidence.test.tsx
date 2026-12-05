// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RecordingEvidenceSection } from "./recording-evidence";
import { localFetch } from "@/lib/api";
vi.mock("@/lib/api", () => ({ localFetch: vi.fn() }));
vi.mock("gt-react", () => ({ useGT: () => (text: string) => text }));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); });

it("automatically displays separate persisted observations, not continuous coverage or historical diagnoses", async () => {
  vi.useFakeTimers();
  vi.mocked(localFetch).mockImplementation(async () => Response.json({ recording: { frames_in_range: 2, audio_segments_in_range: 0 } }));
  render(<RecordingEvidenceSection />);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(screen.getAllByText("Screen observations")).toHaveLength(6);
  expect(screen.getAllByText("Unknown — no transcript evidence")).toHaveLength(6);
  expect(screen.getByText(/not continuous recording coverage/)).toBeVisible();
  expect(screen.getByText(/Historical gap reasons were not recorded/)).toBeVisible();
  expect(localFetch).toHaveBeenCalledTimes(6);
  const query = new URL(vi.mocked(localFetch).mock.calls[0][0], "http://localhost");
  expect(query.pathname).toBe("/activity-summary");
  expect(query.searchParams.get("include_snippets")).toBe("false");
  expect(query.searchParams.get("include_recording")).toBe("true");
});

it("shows unavailable rows and retries automatically after a bounded delay", async () => {
  vi.useFakeTimers();
  vi.mocked(localFetch).mockRejectedValue(new Error("offline"));
  render(<RecordingEvidenceSection />);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(screen.getAllByText("Unavailable")).toHaveLength(6);
  expect(localFetch).toHaveBeenCalledTimes(6);
  vi.mocked(localFetch).mockImplementation(async () => Response.json({ recording: { frames_in_range: 0, audio_segments_in_range: 1 } }));
  await act(async () => { await vi.advanceTimersByTimeAsync(300000); });
  expect(screen.getAllByText("Transcript observations")).toHaveLength(6);
});

it("does not overlap a slow refresh, aborts on unmount, and never polls hidden settings", async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | undefined;
  vi.mocked(localFetch).mockImplementation((_path, init) => { signal = init?.signal as AbortSignal; return new Promise(() => {}); });
  const { unmount } = render(<RecordingEvidenceSection />);
  await act(async () => { await vi.advanceTimersByTimeAsync(900000); });
  expect(localFetch).toHaveBeenCalledTimes(1);
  expect(signal?.aborted).toBe(true);
  expect(screen.getAllByText("Unavailable")).toHaveLength(6);
  expect(screen.getByRole("status")).toHaveTextContent("Evidence request timed out");
  unmount();
  expect(vi.getTimerCount()).toBe(0);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  render(<RecordingEvidenceSection />);
  await act(async () => { await vi.advanceTimersByTimeAsync(900000); });
  expect(localFetch).toHaveBeenCalledTimes(1);
});

it("recovers automatically after a timed-out transport settles without overlapping it", async () => {
  vi.useFakeTimers();
  let finish!: (response: Response) => void;
  vi.mocked(localFetch).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockImplementation(async () => Response.json({ recording: { frames_in_range: 1, audio_segments_in_range: 0 } }));
  render(<RecordingEvidenceSection />);
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getByRole("status")).toHaveTextContent("Evidence request timed out");
  await act(async () => { finish(Response.json({ recording: { frames_in_range: 99, audio_segments_in_range: 99 } })); });
  expect(screen.getAllByText("Unavailable")).toHaveLength(1);
  expect(screen.getAllByText("Screen observations")).toHaveLength(5);
  expect(screen.getByRole("status")).not.toHaveTextContent("Waiting for cancellation");
  await act(async () => { await vi.advanceTimersByTimeAsync(300000); });
  expect(screen.getAllByText("Screen observations")).toHaveLength(6);
});

it("waits for a hidden request to settle before refreshing on return", async () => {
  vi.useFakeTimers();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  let finish!: (response: Response) => void;
  let signal: AbortSignal | undefined;
  vi.mocked(localFetch).mockImplementationOnce((_path, init) => {
    signal = init?.signal as AbortSignal;
    return new Promise(resolve => { finish = resolve; });
  }).mockImplementation(async () => Response.json({ recording: { frames_in_range: 0, audio_segments_in_range: 1 } }));
  render(<RecordingEvidenceSection />);
  visibility.mockReturnValue("hidden");
  fireEvent(document, new Event("visibilitychange"));
  expect(signal?.aborted).toBe(true);
  visibility.mockReturnValue("visible");
  fireEvent(document, new Event("visibilitychange"));
  expect(localFetch).toHaveBeenCalledTimes(1);
  await act(async () => { finish(Response.json({ recording: { frames_in_range: 99, audio_segments_in_range: 0 } })); });
  expect(screen.getAllByText("Transcript observations")).toHaveLength(6);
  expect(screen.queryByText("Screen observations")).toBeNull();
});
