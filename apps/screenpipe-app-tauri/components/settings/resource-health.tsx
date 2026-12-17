// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useEffect, useState } from "react";
import { useGT } from "gt-react";
import { localFetch } from "@/lib/api";

type Health = {
  state: "collecting" | "current" | "stale" | "unavailable";
  sample_age_seconds: number | null;
  process_tree_cpu_percent: number | null;
  process_tree_rss_gib: number | null;
  available_ram_gib: number | null;
};

function validHealth(value: unknown): value is Health {
  if (!value || typeof value !== "object") return false;
  const v = value as Health;
  if (!["collecting", "current", "stale", "unavailable"].includes(v.state)) return false;
  const numbers = [v.sample_age_seconds, v.process_tree_cpu_percent, v.process_tree_rss_gib, v.available_ram_gib];
  return numbers.every(n => n === null || (typeof n === "number" && Number.isFinite(n) && n >= 0)) &&
    (!["current", "stale"].includes(v.state) || numbers.every(n => n !== null));
}

function Readings() {
  const ui = useGT();
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let refreshPending = false;
    let ageUpdatedAt = Date.now();
    const markStale = () => {
      const now = Date.now();
      const elapsed = Math.max(0, Math.floor((now - ageUpdatedAt) / 1000));
      ageUpdatedAt += elapsed * 1000;
      setHealth(previous => previous && (previous.state === "current" || previous.state === "stale")
        ? { ...previous, state: "stale", sample_age_seconds: previous.sample_age_seconds! + elapsed }
        : previous);
    };
    // Read visibility afresh after awaits; it can change during a request.
    const isHidden = () => document.visibilityState === "hidden";
    const poll = async () => {
      if (stopped || isHidden()) return;
      if (controller) { refreshPending = true; return; }
      clearTimeout(timer);
      refreshPending = false;
      markStale();
      const request = new AbortController();
      controller = request;
      timeout = setTimeout(() => request.abort(), 5000);
      try {
        const response = await localFetch("/resources/health", { signal: request.signal });
        const value: unknown = await response.json();
        if (!response.ok || !validHealth(value)) throw new Error("Unavailable");
        if (!stopped && !request.signal.aborted) {
          ageUpdatedAt = Date.now();
          setHealth(value);
        }
      } catch {
        if (!stopped && document.visibilityState !== "hidden" && !refreshPending) {
          setHealth({ state: "unavailable", sample_age_seconds: null, process_tree_cpu_percent: null, process_tree_rss_gib: null, available_ram_gib: null });
        }
      } finally {
        clearTimeout(timeout);
        controller = undefined;
        if (!stopped && document.visibilityState !== "hidden") {
          if (refreshPending) void poll();
          else timer = setTimeout(poll, 30000);
        }
      }
    };
    const onVisibilityChange = () => {
      clearTimeout(timer);
      markStale();
      if (document.visibilityState === "hidden") {
        controller?.abort();
      } else {
        void poll();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    void poll();
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      clearTimeout(timer);
      clearTimeout(timeout);
      controller?.abort();
    };
  }, []);
  const labels = { collecting: ui("Collecting a resource sample"), current: ui("Current sample"), stale: ui("Stale sample"), unavailable: ui("Resource status unavailable") };
  const show = health?.state === "current" || health?.state === "stale";
  return <div className="mt-3 space-y-2 text-xs">
    <p role="status">{labels[health?.state ?? "collecting"]}</p>
    {show && <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 tabular-nums">
      <dt>{ui("Process-tree CPU")}</dt><dd>{health.process_tree_cpu_percent?.toFixed(1)}%</dd>
      <dt>{ui("Process-tree summed RSS")}</dt><dd>{health.process_tree_rss_gib?.toFixed(2)} GiB</dd>
      <dt>{ui("Available system RAM")}</dt><dd>{health.available_ram_gib?.toFixed(2)} GiB</dd>
      <dt>{ui("Sample age (seconds)")}</dt><dd>{health.sample_age_seconds}</dd>
    </dl>}
    <p className="text-muted-foreground">{ui("Existing local samples refresh about every 30 seconds. CPU uses 100% per logical core and can exceed 100%. Summed RSS can count shared memory more than once; it is not unique physical memory.")}</p>
  </div>;
}

export function ResourceHealthSection() {
  const ui = useGT();
  const [open, setOpen] = useState(false);
  return <section className="rounded-lg border border-border px-3 py-2.5">
    <button type="button" className="w-full text-left text-sm font-medium focus-visible:outline focus-visible:outline-2" aria-expanded={open} aria-controls="resource-health-details" onClick={() => setOpen(!open)}>{ui("Local resource health")}</button>
    {open && <div id="resource-health-details"><Readings /></div>}
  </section>;
}
