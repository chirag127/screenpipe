// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

export type RecordingEvidence = { screen: "observed" | "unknown"; audio: "observed" | "unknown" };
export type EvidenceWindow = { start: string; end: string };

/** Counts prove observations, never continuous capture or the cause of a gap. */
export function recordingEvidence(value: unknown): RecordingEvidence {
  const unknown: RecordingEvidence = { screen: "unknown", audio: "unknown" };
  if (!value || typeof value !== "object") return unknown;
  const response = value as Record<string, unknown>;
  if (response.data_status === "privacy_processing") return unknown;
  if (!response.recording || typeof response.recording !== "object") return unknown;
  const counts = response.recording as Record<string, unknown>;
  const observed = (count: unknown) => typeof count === "number" && Number.isSafeInteger(count) && count > 0;
  return {
    screen: observed(counts.frames_in_range) ? "observed" : "unknown",
    audio: observed(counts.audio_segments_in_range) ? "observed" : "unknown",
  };
}

export function recentEvidenceWindows(now: Date): EvidenceWindow[] {
  const end = now.getTime();
  if (!Number.isFinite(end)) return [];
  const hour = 3_600_000;
  return Array.from({ length: 6 }, (_, index) => ({
    start: new Date(end - (6 - index) * hour).toISOString(),
    end: new Date(end - (5 - index) * hour).toISOString(),
  }));
}
