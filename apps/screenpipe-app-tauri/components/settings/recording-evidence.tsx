// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useEffect, useState } from "react";
import { useGT } from "gt-react";
import { localFetch } from "@/lib/api";
import { recordingEvidence, recentEvidenceWindows, type EvidenceWindow, type RecordingEvidence } from "@/lib/recording-evidence";

type Row = EvidenceWindow & { evidence?: RecordingEvidence; unavailable?: boolean };

/** A bounded observation table, not an inferred recording-duration chart. */
export function RecordingEvidenceSection() {
  const ui = useGT();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    let stopped = false;
    let busy = false;
    let refreshPending = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    const hidden = () => document.visibilityState === "hidden";
    const refresh = async () => {
      if (stopped || hidden()) return;
      if (busy) { refreshPending = true; return; }
      busy = true;
      refreshPending = false;
      clearTimeout(timer);
      setLoading(true);
      setTimedOut(false);
      const next: Row[] = recentEvidenceWindows(new Date());
      setRows(next);
      for (const row of next) {
        if (stopped || hidden()) break;
        const request = new AbortController();
        controller = request;
        timeout = setTimeout(() => {
          request.abort();
          if (!stopped && !hidden()) {
            setTimedOut(true);
            setLoading(false);
            setRows(next.map(item => item.evidence ? { ...item } : { ...item, unavailable: true }));
          }
          // Keep ownership until transport settles; never overlap a stuck request.
        }, 5000);
        try {
          const params = new URLSearchParams({
            start_time: row.start, end_time: row.end,
            include_recording: "true", include_apps: "false", include_windows: "false",
            include_key_texts: "false", include_memories: "false", include_snippets: "false",
            include_guidance: "false", include_starred: "false",
          });
          const response = await localFetch(`/activity-summary?${params}`, { signal: request.signal });
          if (!response.ok) throw new Error("Unavailable");
          const value: unknown = await response.json();
          if (request.signal.aborted) throw new Error("Unavailable");
          row.evidence = recordingEvidence(value);
        } catch {
          row.unavailable = true;
        } finally {
          clearTimeout(timeout);
          controller = undefined;
        }
        if (!stopped && !hidden()) setRows(next.map(item => ({ ...item })));
      }
      busy = false;
      if (!stopped && !hidden()) {
        setTimedOut(false);
        setLoading(false);
        if (refreshPending) void refresh();
        else timer = setTimeout(refresh, 300000);
      }
    };
    const visibilityChanged = () => {
      clearTimeout(timer);
      if (hidden()) controller?.abort();
      else void refresh();
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    void refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(timeout);
      controller?.abort();
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, []);
  const format = (time: string) => new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(new Date(time));
  return <section className="rounded-lg border border-border px-3 py-2.5 space-y-2">
    <h3 className="text-sm font-medium">{ui("Recording evidence — last 6 hours")}</h3>
    <p className="text-xs text-muted-foreground">{ui("Persisted observations, not continuous recording coverage. Audio shows saved transcripts, not all captured sound. Unknown does not prove recording stopped.")}</p>
    <p className="text-xs text-muted-foreground">{ui("Historical gap reasons were not recorded by this view. Paused, disconnected, capture failure, and persistence failure cannot be inferred from missing observations.")}</p>
    <p role="status" className="text-xs">{timedOut ? ui("Evidence request timed out. Waiting for cancellation before retrying automatically.") : loading ? ui("Checking saved evidence…") : ui("Checked saved evidence. Refreshes automatically every 5 minutes while visible.")}</p>
    <div className="overflow-x-auto">
      <table className="w-full text-xs text-left tabular-nums">
        <caption className="sr-only">{ui("Screen and transcript observations by elapsed-hour interval")}</caption>
        <thead><tr><th scope="col" className="py-2 pr-3">{ui("Local interval")}</th><th scope="col" className="pr-3">{ui("Screen")}</th><th scope="col">{ui("Audio transcripts")}</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.start} className="border-t border-border">
          <th scope="row" className="py-2 pr-3 font-normal">{format(row.start)} – {format(row.end)}</th>
          {row.unavailable ? <td colSpan={2}>{ui("Unavailable")}</td> : <>
            <td className="pr-3">{!row.evidence ? ui("Checking…") : row.evidence.screen === "observed" ? ui("Screen observations") : ui("Unknown — no screen evidence")}</td>
            <td>{!row.evidence ? ui("Checking…") : row.evidence.audio === "observed" ? ui("Transcript observations") : ui("Unknown — no transcript evidence")}</td>
          </>}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
