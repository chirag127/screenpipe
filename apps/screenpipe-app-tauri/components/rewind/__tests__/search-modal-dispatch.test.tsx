// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localFetch } from "@/lib/api";
import { searchConversations } from "@/lib/chat-storage";
import { useKeywordSearchStore } from "@/lib/hooks/use-keyword-search-store";
import { SearchModal } from "../search-modal";

vi.mock("@/lib/api", () => ({ localFetch: vi.fn(), getApiBaseUrl: () => "http://localhost:3030", appendAuthToken: (url: string) => url }));
vi.mock("@/lib/chat-storage", () => ({ CHAT_HISTORY_INITIAL_LIMIT: 30, getCachedRecentChats: () => [], prefetchRecentChats: async () => [], listConversations: async () => [], searchConversations: vi.fn(async () => []) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {}, emit: async () => {} }));
vi.mock("@/lib/utils/tauri", () => ({ commands: {} }));
vi.mock("@/lib/chat-utils", () => ({ showChatWithPrefill: vi.fn() }));
vi.mock("@/lib/search/ai-search", () => ({ momentSearchTerms: () => [], searchWithScreenpipeAuto: vi.fn() }));
vi.mock("@/lib/hooks/use-platform", () => ({ usePlatform: () => ({ isMac: false }) }));
vi.mock("posthog-js", () => ({ default: { capture: vi.fn() } }));
vi.mock("@/lib/analytics/qualified-value", () => ({ qualifiedValue: { searchResultOpened: vi.fn() } }));

function json(body: unknown, status = 200) { return new Response(JSON.stringify(body), { status }); }
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}
const requests = () => vi.mocked(localFetch).mock.calls.map(([input]) => new URL(String(input), "http://localhost"));
const keywords = () => requests().filter(url => url.pathname === "/search/keyword");
async function typeQuery(scope = "All") {
  render(<SearchModal isOpen onClose={() => {}} onNavigateToTimestamp={() => {}} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "term" } });
  if (scope !== "All") fireEvent.click(screen.getByRole("button", { name: scope, exact: true }));
  await act(async () => { await new Promise(r => setTimeout(r, 300)); });
}

beforeEach(() => {
  vi.clearAllMocks();
  useKeywordSearchStore.getState().resetSearch();
  // jsdom lacks this browser API; keep real abort propagation in tests.
  if (!AbortSignal.any) Object.defineProperty(AbortSignal, "any", { configurable: true, value: (signals: AbortSignal[]) => {
    const controller = new AbortController();
    for (const signal of signals) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener("abort", () => controller.abort(), { once: true });
    }
    return controller.signal;
  } });
  vi.mocked(localFetch).mockImplementation(async input => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname === "/search/keyword" || url.pathname === "/speakers/search" || url.pathname === "/raw_sql") return json([]);
    if (url.pathname === "/search") return json({ data: [] });
    throw new Error(`Unexpected synthetic request ${url.pathname}`);
  });
});
afterEach(() => { cleanup(); useKeywordSearchStore.getState().resetSearch(); });

// AX-only candidates exercise raw-page pagination without fetching thumbnails.
function hiddenPage() {
  return Array.from({ length: 24 }, (_, i) => ({
    representative: { frame_id: i + 1, timestamp: "2026-06-19T12:00:00Z", text_positions: [], app_name: "Editor", window_name: "Editor", confidence: 1, text: "term", url: "", text_source: "accessibility" },
    group_size: 1, start_time: "2026-06-19T12:00:00Z", end_time: "2026-06-19T12:00:00Z", frame_ids: [i + 1],
  }));
}

describe("selected search scope dispatch", () => {
  it.each(["Editor, Inc.", "Editor & Notes"]) ("preserves the exact %s facet while paging with date bounds", async (app) => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
    vi.mocked(localFetch).mockImplementation(async input => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname !== "/search/keyword") return json([]);
      const offset = Number(url.searchParams.get("offset"));
      return json(hiddenPage().map((group, i) => ({ ...group, representative: {
        ...group.representative, frame_id: offset + i + 1, text_source: "ocr",
        app_name: i < 12 ? app : "Browser",
        timestamp: url.searchParams.has("start_time") || i % 2 === 0 ? "2026-06-19T12:00:00Z" : "2026-06-18T12:00:00Z",
      } })));
    });
    try {
      await typeQuery("Screen");
      fireEvent.click(await screen.findByRole("button", { name: `${app} (12)` }));
      fireEvent.click(await screen.findByRole("button", { name: "Jun 19 (6)" }));
      fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
      await waitFor(() => expect(keywords().at(-1)?.searchParams.get("offset")).toBe("24"));
      const params = keywords().at(-1)!.searchParams;
      expect(params.get("app_names")).toBe(app.includes(",") ? null : app);
      expect(params.get("start_time")).toBe(new Date("2026-06-19T00:00:00").toISOString());
      expect(params.get("end_time")).toBe(new Date("2026-06-19T23:59:59.999").toISOString());
      await waitFor(() => expect(document.querySelectorAll("[data-frame-id]")).toHaveLength(24));
      expect(screen.queryByText("Browser", { selector: "p" })).not.toBeInTheDocument();
      if (app.includes(",")) expect(screen.getByText(/App filter applies to loaded frames only/)).toBeInTheDocument();
    } finally { vi.unstubAllGlobals(); }
  });

  it("leaves a pending app browse when editing the query and selecting Keys", async () => {
    const browse = deferred<Response>();
    let browseSignal: AbortSignal | undefined;
    vi.mocked(localFetch).mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/raw_sql") return json([{ name: "Editor", count: 10, last_seen: "2026-06-19T12:00:00Z" }]);
      if (url.pathname === "/search" && url.searchParams.get("content_type") === "ocr") {
        browseSignal = init?.signal ?? undefined;
        return browse.promise;
      }
      if (url.pathname === "/search") return json({ data: [{ content: { id: 1, timestamp: "2026-06-19T12:00:00Z", event_type: "text", text_content: "ordinary input", app_name: "Editor", window_title: "Editor" } }] });
      return json([]);
    });
    render(<SearchModal isOpen onClose={() => {}} onNavigateToTimestamp={() => {}} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "@Editor" } });
    fireEvent.click(await screen.findByRole("button", { name: /Editor 10 frames/ }));
    await waitFor(() => expect(browseSignal).toBeDefined());
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "ordinary" } });
    fireEvent.click(screen.getByRole("button", { name: "Keys", exact: true }));
    expect(await screen.findByText("ordinary input")).toBeInTheDocument();
    expect(browseSignal?.aborted).toBe(true);
    expect(screen.queryByLabelText("Searching")).not.toBeInTheDocument();
    await act(async () => { browse.resolve(json({ data: [] })); });
    expect(screen.getByText("ordinary input")).toBeInTheDocument();
  });

  it.each(["http", "transport", "json"])("shows retry UI for a Keys %s failure", async (failure) => {
    let fail = true;
    vi.mocked(localFetch).mockImplementation(async input => {
      if (!String(input).startsWith("/search?")) return json([]);
      if (!fail) return json({ data: [{ content: { id: 1, timestamp: "2026-06-19T12:00:00Z", event_type: "text", text_content: "recovered input", app_name: "Editor", window_title: "Editor" } }] });
      if (failure === "transport") throw new Error("Connection unavailable");
      return failure === "http" ? json({}, 500) : new Response("invalid json");
    });
    await typeQuery("Keys");
    expect(await screen.findByText("Search failed")).toBeInTheDocument();
    expect(screen.queryByText(/No keyboard or clipboard matches/)).not.toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("recovered input")).toBeInTheDocument();
    expect(useKeywordSearchStore.getState().error).toBeNull();
  });

  it("ignores an obsolete Keys failure while the replacement remains pending", async () => {
    const old = deferred<Response>();
    const current = deferred<Response>();
    vi.mocked(localFetch).mockImplementation(async input => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname !== "/search") return json([]);
      return url.searchParams.get("q") === "term" ? old.promise : current.promise;
    });
    await typeQuery("Keys");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "replacement" } });
    await waitFor(() => expect(requests().filter(u => u.pathname === "/search")).toHaveLength(2));
    await act(async () => { old.resolve(json({}, 500)); });
    expect(useKeywordSearchStore.getState().error).toBeNull();
    expect(useKeywordSearchStore.getState().isSearchingUiEvents).toBe(true);
    await act(async () => { current.resolve(json({ data: [] })); });
    expect(useKeywordSearchStore.getState().isSearchingUiEvents).toBe(false);
  });
  it.each(["empty", "failed"])("keeps active app/date controls clearable after a %s filtered pass", async (outcome) => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
    vi.mocked(localFetch).mockImplementation(async input => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname !== "/search/keyword") return json([]);
      if (url.searchParams.has("start_time")) return json([], outcome === "failed" ? 500 : 200);
      return json(hiddenPage().map((group, i) => ({ ...group, representative: {
        ...group.representative, text_source: "ocr",
        app_name: url.searchParams.get("app_names") || (i < 12 ? "Editor" : "Browser"),
        timestamp: i % 2 ? "2026-06-18T12:00:00Z" : "2026-06-19T12:00:00Z",
      } })));
    });
    try {
      await typeQuery("Screen");
      fireEvent.click(await screen.findByRole("button", { name: "Editor (12)" }));
      fireEvent.click(await screen.findByRole("button", { name: "Jun 19 (12)" }));
      await waitFor(() => expect(useKeywordSearchStore.getState().isSearching).toBe(false));
      expect(screen.getByRole("button", { name: "Editor (0)" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "2026-06-19 (0)" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
      await waitFor(() => {
        expect(keywords().at(-1)?.searchParams.has("app_names")).toBe(false);
        expect(keywords().at(-1)?.searchParams.has("start_time")).toBe(false);
      });
      expect(await screen.findByRole("button", { name: "Editor (12)" })).toBeInTheDocument();
    } finally { vi.unstubAllGlobals(); }
  });
  it("retains applied results for timeline review when closing and aborts pending pages", async () => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
    const pending = deferred<Response>();
    let pageSignal: AbortSignal | undefined;
    vi.mocked(localFetch).mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname !== "/search/keyword") return json([]);
      if (url.searchParams.get("offset") !== "0") {
        pageSignal = init?.signal ?? undefined;
        return pending.promise;
      }
      return json(hiddenPage().map(group => ({ ...group, representative: { ...group.representative, text_source: "ocr" } })));
    });
    try {
      const props = { onClose: () => {}, onNavigateToTimestamp: () => {} };
      const view = render(<SearchModal isOpen {...props} />);
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "term" } });
      fireEvent.click(screen.getByRole("button", { name: "Screen", exact: true }));
      fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
      await waitFor(() => expect(keywords()).toHaveLength(2));
      view.rerender(<SearchModal isOpen={false} {...props} />);
      expect(pageSignal?.aborted).toBe(true);
      expect(useKeywordSearchStore.getState().searchResults).toHaveLength(24);
      expect(useKeywordSearchStore.getState().searchQuery).toBe("term");
      await act(async () => { pending.resolve(json([])); });
      expect(useKeywordSearchStore.getState().searchResults).toHaveLength(24);
    } finally { vi.unstubAllGlobals(); }
  });
  it("preserves app and date bounds on pages and keeps active facets clearable", async () => {
    // Keep thumbnail children outside the viewport; readiness is not bypassed.
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
    vi.mocked(localFetch).mockImplementation(async input => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname !== "/search/keyword") return json([]);
      const rows = hiddenPage().map((group, i) => ({ ...group, representative: {
        ...group.representative,
        text_source: "ocr",
        app_name: url.searchParams.get("app_names") || (i < 12 ? "Editor" : "Browser"),
        timestamp: url.searchParams.has("start_time") ? "2026-06-19T12:00:00Z" : i % 2 ? "2026-06-18T12:00:00Z" : "2026-06-19T12:00:00Z",
      } }));
      return json(rows);
    });
    try {
      await typeQuery("Screen");
      fireEvent.click(await screen.findByRole("button", { name: "Editor (12)" }));
      await waitFor(() => expect(keywords().at(-1)?.searchParams.get("app_names")).toBe("Editor"));
      fireEvent.click(await screen.findByRole("button", { name: "Jun 19 (12)" }));
      await screen.findByRole("button", { name: "Load more" });
      fireEvent.click(screen.getByRole("button", { name: "Load more" }));
      await waitFor(() => expect(keywords().at(-1)?.searchParams.get("offset")).toBe("24"));
      const params = keywords().at(-1)!.searchParams;
      expect(params.get("app_names")).toBe("Editor");
      expect(params.get("start_time")).toBe(new Date("2026-06-19T00:00:00").toISOString());
      expect(params.get("end_time")).toBe(new Date("2026-06-19T23:59:59.999").toISOString());
      expect(screen.getByRole("button", { name: "Editor (24)" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Jun 19 (24)" }));
      await waitFor(() => expect(keywords().at(-1)?.searchParams.has("start_time")).toBe(false));
    } finally { vi.unstubAllGlobals(); }
  });

  it("ignores a cancelled input response after a new query", async () => {
    const old = deferred<Response>();
    let signal: AbortSignal | undefined;
    vi.mocked(localFetch).mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/search" && url.searchParams.get("q") === "term") {
        signal = init?.signal ?? undefined;
        return old.promise;
      }
      return json({ data: [] });
    });
    await typeQuery("Keys");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "replacement" } });
    expect(signal?.aborted).toBe(true);
    await waitFor(() => expect(requests().filter(u => u.pathname === "/search")).toHaveLength(2));
    await act(async () => { old.resolve(json({ data: [{ content: { id: 1, text_content: "stale", timestamp: "2026-06-19T12:00:00Z" } }] })); });
    expect(useKeywordSearchStore.getState().uiEventResults).toEqual([]);
    expect(useKeywordSearchStore.getState().isSearchingUiEvents).toBe(false);
  });
  it("searches audio only after selecting a speaker", async () => {
    vi.mocked(localFetch).mockImplementation(async input => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/speakers/search") return json([{ id: 1, name: "Synthetic speaker", metadata: "" }]);
      if (url.pathname === "/search") return json({ data: [] });
      return json([]);
    });
    render(<SearchModal isOpen onClose={() => {}} onNavigateToTimestamp={() => {}} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "@Synthetic" } });
    fireEvent.click(await screen.findByRole("button", { name: "Synthetic speaker" }));
    await waitFor(() => expect(requests().filter(u => u.pathname === "/search").map(u => u.searchParams.get("content_type"))).toEqual(["audio"]));
    expect(keywords()).toHaveLength(0);
    expect(searchConversations).not.toHaveBeenCalled();
  });

  it("does not keep unrelated chat loading visible after switching to Screen", async () => {
    const chats = deferred<never[]>();
    vi.mocked(searchConversations).mockReturnValueOnce(chats.promise);
    await typeQuery("Chats");
    fireEvent.click(screen.getByRole("button", { name: "Screen", exact: true }));
    await waitFor(() => expect(useKeywordSearchStore.getState().isSearching).toBe(false));
    expect(await screen.findByText(/No screen matches/i)).toBeInTheDocument();
    await act(async () => { chats.resolve([]); });
  });
  it("retries a failed raw candidate page at the same offset", async () => {
    vi.mocked(localFetch).mockImplementation(async input => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/search/keyword") return url.searchParams.get("offset") === "0" ? json(hiddenPage()) : json({}, 500);
      return json([]);
    });
    await typeQuery("Screen");
    await waitFor(() => expect(keywords().map(u => u.searchParams.get("offset"))).toEqual(["0", "24"]));
    fireEvent.click(await screen.findByRole("button", { name: "Search more frames" }));
    await waitFor(() => expect(keywords().map(u => u.searchParams.get("offset"))).toEqual(["0", "24", "24"]));
  });

  it("does not let a stale page advance a new scope generation", async () => {
    const page = deferred<Response>();
    vi.mocked(localFetch).mockImplementation(async input => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/search/keyword") return url.searchParams.get("offset") === "0" ? json(hiddenPage()) : page.promise;
      return url.pathname === "/search" ? json({ data: [] }) : json([]);
    });
    await typeQuery("Screen");
    await waitFor(() => expect(keywords()).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: "Keys", exact: true }));
    await act(async () => { page.resolve(json([])); });
    fireEvent.click(screen.getByRole("button", { name: "Screen", exact: true }));
    await waitFor(() => expect(keywords().map(u => u.searchParams.get("offset"))).toEqual(["0", "24", "0", "24"]));
  });
  it.each([
    ["Screen", ["/search/keyword"], 0],
    ["Keys", ["/search:input"], 0],
    ["Chats", [], 1],
    ["All", ["/search/keyword", "/search:input", "/speakers/search"], 1],
  ] as const)("dispatches only %s work", async (scope, paths, chats) => {
    await typeQuery(scope);
    await waitFor(() => expect(requests().filter(u => u.pathname !== "/raw_sql").map(u => u.pathname === "/search" ? `${u.pathname}:${u.searchParams.get("content_type")}` : u.pathname)).toEqual(paths));
    expect(searchConversations).toHaveBeenCalledTimes(chats);
  });

  it("cancels a pending screen request when switching to Keys", async () => {
    const pending = deferred<Response>();
    let signal: AbortSignal | undefined;
    vi.mocked(localFetch).mockImplementation(async (input, init) => {
      if (String(input).startsWith("/search/keyword?")) { signal = init?.signal ?? undefined; return pending.promise; }
      return String(input).startsWith("/search?") ? json({ data: [] }) : json([]);
    });
    await typeQuery("Screen");
    fireEvent.click(screen.getByRole("button", { name: "Keys", exact: true }));
    await waitFor(() => expect(signal?.aborted).toBe(true));
    pending.resolve(json([]));
    await waitFor(() => expect(requests().filter(u => u.pathname === "/search")).toHaveLength(1));
    expect(useKeywordSearchStore.getState().searchQuery).toBe("");
  });
});
