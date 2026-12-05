// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ResourceHealthSection } from "./resource-health";
import { localFetch } from "@/lib/api";
vi.mock("@/lib/api", () => ({ localFetch: vi.fn() }));
vi.mock("gt-react", () => ({ useGT: () => (text: string) => text }));
const current = { state: "current", sample_age_seconds: 12, process_tree_cpu_percent: 225, process_tree_rss_gib: 1.5, available_ram_gib: 8 };
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); });
it("fetches only on demand and labels summed process-tree measurements accurately", async () => {
  vi.mocked(localFetch).mockResolvedValue(Response.json(current));
  render(<ResourceHealthSection />);
  expect(localFetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Local resource health" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Current sample"));
  expect(screen.getByText("225.0%")).toBeVisible();
  expect(screen.getByText("Process-tree summed RSS")).toBeVisible();
  expect(screen.getByText(/not unique physical memory/)).toBeVisible();
  fireEvent.click(screen.getByRole("button"));
  expect(screen.queryByRole("status")).toBeNull();
});
it.each(["collecting", "stale", "unavailable"])("renders %s without claiming a current reading", async state => {
  vi.mocked(localFetch).mockResolvedValue(Response.json({ ...current, state }));
  render(<ResourceHealthSection />);
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(localFetch).toHaveBeenCalledTimes(1));
  expect(screen.getByRole("status").textContent).not.toBe("Current sample");
});
it("rejects incomplete readings", async () => {
  vi.mocked(localFetch).mockResolvedValue(Response.json({state: "current"}));
  render(<ResourceHealthSection />);
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Resource status unavailable"));
});
it("does not overlap slow polls and aborts when collapsed", async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | undefined;
  vi.mocked(localFetch).mockImplementation((_path, init) => { signal = init?.signal as AbortSignal; return new Promise(() => {}); });
  render(<ResourceHealthSection />);
  fireEvent.click(screen.getByRole("button"));
  await act(async () => { await vi.advanceTimersByTimeAsync(90000); });
  expect(localFetch).toHaveBeenCalledTimes(1);
  expect(signal?.aborted).toBe(true);
  fireEvent.click(screen.getByRole("button"));
  await act(async () => { await vi.advanceTimersByTimeAsync(90000); });
  expect(localFetch).toHaveBeenCalledTimes(1);
});
it.each([false, true])("refreshes immediately on return and never presents the old sample as current (failure=%s)", async failure => {
  vi.useFakeTimers();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  let finish!: (response: Response) => void;
  vi.mocked(localFetch).mockResolvedValueOnce(Response.json(current))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { unmount } = render(<ResourceHealthSection />);
  fireEvent.click(screen.getByRole("button"));
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(screen.getByRole("status")).toHaveTextContent("Current sample");
  visibility.mockReturnValue("hidden");
  fireEvent(document, new Event("visibilitychange"));
  expect(screen.getByRole("status")).toHaveTextContent("Stale sample");
  await act(async () => { await vi.advanceTimersByTimeAsync(120000); });
  expect(localFetch).toHaveBeenCalledTimes(1);
  visibility.mockReturnValue("visible");
  fireEvent(document, new Event("visibilitychange"));
  expect(localFetch).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("status")).toHaveTextContent("Stale sample");
  expect(screen.getByText("132")).toBeVisible();
  await act(async () => {
    finish(failure ? new Response(null, { status: 503 }) : Response.json({ ...current, sample_age_seconds: 2 }));
  });
  expect(screen.getByRole("status")).toHaveTextContent(failure ? "Resource status unavailable" : "Current sample");
  expect(screen.queryByText("132")).toBeNull();
  if (!failure) expect(screen.getByText("2")).toBeVisible();
  unmount();
  fireEvent(document, new Event("visibilitychange"));
  await act(async () => { await vi.advanceTimersByTimeAsync(90000); });
  expect(localFetch).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it("waits for an aborted hidden request to settle before refreshing on return", async () => {
  vi.useFakeTimers();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  let finish!: (response: Response) => void;
  let signal: AbortSignal | undefined;
  vi.mocked(localFetch).mockImplementationOnce((_path, init) => {
    signal = init?.signal as AbortSignal;
    return new Promise(resolve => { finish = resolve; });
  }).mockResolvedValueOnce(Response.json({ ...current, sample_age_seconds: 3 }));
  render(<ResourceHealthSection />);
  fireEvent.click(screen.getByRole("button"));
  visibility.mockReturnValue("hidden");
  fireEvent(document, new Event("visibilitychange"));
  expect(signal?.aborted).toBe(true);
  visibility.mockReturnValue("visible");
  fireEvent(document, new Event("visibilitychange"));
  fireEvent(document, new Event("visibilitychange"));
  expect(localFetch).toHaveBeenCalledTimes(1);
  await act(async () => { finish(Response.json(current)); });
  expect(localFetch).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("status")).toHaveTextContent("Current sample");
  expect(screen.getByText("3")).toBeVisible();
  expect(screen.queryByText("12")).toBeNull();
});

it("does not poll a hidden document", async () => {
  vi.useFakeTimers();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  render(<ResourceHealthSection />);
  fireEvent.click(screen.getByRole("button"));
  await act(async () => { await vi.advanceTimersByTimeAsync(90000); });
  expect(localFetch).not.toHaveBeenCalled();
});
