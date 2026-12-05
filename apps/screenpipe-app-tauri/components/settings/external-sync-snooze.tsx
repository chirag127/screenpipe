// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useEffect, useRef, useState } from "react";
import { useGT } from "gt-react";
import { localFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";

type Status = { snoozed_until: number | null };
function validStatus(value: unknown): value is Status {
  if (!value || typeof value !== "object") return false;
  const until = (value as Status).snoozed_until;
  return until === null || (Number.isSafeInteger(until) && Number(until) > 0);
}

export function ExternalSyncSnooze() {
  const ui = useGT();
  const [status, setStatus] = useState<Status | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [now, setNow] = useState(Date.now());
  const active = useRef<AbortController | null>(null);
  const version = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (stopped) return;
      if (document.visibilityState !== "hidden" && !active.current) {
        const controller = new AbortController();
        const requestVersion = version.current;
        active.current = controller;
        const timeout = setTimeout(() => controller.abort(), 5000);
        try {
          const response = await localFetch("/memories/external-sync/snooze", { signal: controller.signal });
          const value: unknown = await response.json();
          if (!response.ok || !validStatus(value)) throw new Error("Unavailable");
          if (mounted.current && requestVersion === version.current) {
            setStatus(value); setUnavailable(false); setNow(Date.now());
          }
        } catch {
          if (mounted.current && requestVersion === version.current) setUnavailable(true);
        } finally {
          clearTimeout(timeout);
          if (active.current === controller) active.current = null;
        }
      }
      if (!stopped) timer = setTimeout(poll, 30000);
    };
    void poll();
    return () => { stopped = true; mounted.current = false; version.current++; clearTimeout(timer); active.current?.abort(); };
  }, []);

  async function update(seconds: number) {
    if (saving) return;
    version.current++;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setSaving(true); setSaveError(false);
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await localFetch("/memories/external-sync/snooze", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seconds }), signal: controller.signal,
      });
      const value: unknown = await response.json();
      if (!response.ok || !validStatus(value)) throw new Error("Could not save");
      if (mounted.current) { setStatus(value); setUnavailable(false); setNow(Date.now()); }
    } catch {
      // A lost response can follow a successful write. Recheck rather than claim
      // that the old status is still authoritative.
      if (mounted.current) { setSaveError(true); setUnavailable(true); }
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) active.current = null;
      if (mounted.current) setSaving(false);
    }
  }

  const until = status?.snoozed_until;
  const snoozed = until != null && until * 1000 > now;
  return <section className="rounded-lg border border-border px-3 py-2.5 space-y-2">
    <h3 className="text-sm font-medium">{ui("Automatic memory sync")}</h3>
    <p role="status" className="text-xs">
      {unavailable ? ui("Automatic sync status unavailable") : !status ? ui("Checking automatic sync") : snoozed
        ? <>{ui("Snoozed until")} {new Date(until * 1000).toLocaleTimeString()}</>
        : ui("Normal automatic schedule")}
    </p>
    <p className="text-xs text-muted-foreground">{ui("Temporarily defer automatic memory exports to connected apps. Recording, running work, and Sync now are unchanged. Disabled destinations stay disabled. Automatic sync resumes on its next scheduled check, within five minutes of expiry or Resume now.")}</p>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={saving || !status || unavailable} onClick={() => void update(3600)}>{ui("Snooze for 1 hour")}</Button>
      <Button size="sm" variant="outline" disabled={saving || !status || unavailable} onClick={() => void update(86400)}>{ui("Snooze for 24 hours")}</Button>
      {snoozed && <Button size="sm" variant="outline" disabled={saving} onClick={() => void update(0)}>{ui("Resume now")}</Button>}
    </div>
    {saveError && <p role="alert" className="text-xs">{ui("Could not confirm the change. Status will be checked again automatically.")}</p>}
  </section>;
}
