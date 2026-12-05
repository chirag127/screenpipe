// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { describe, expect, it } from "vitest";
import { recordingEvidence, recentEvidenceWindows } from "./recording-evidence";

describe("recording evidence", () => {
  it("does not turn reachable or recently healthy API into persisted coverage", () => {
    expect(recordingEvidence({ data_status: "empty_but_recording", recording: { recent_capture: true, frames_in_range: 0, audio_segments_in_range: 0 } })).toEqual({ screen: "unknown", audio: "unknown" });
  });
  it("keeps screen and persisted transcripts separate and never infers duration", () => {
    expect(recordingEvidence({ recording: { frames_in_range: 9000, audio_segments_in_range: 0 } })).toEqual({ screen: "observed", audio: "unknown" });
    expect(recordingEvidence({ recording: { frames_in_range: 0, audio_segments_in_range: 1 } })).toEqual({ screen: "unknown", audio: "observed" });
  });
  it.each([{}, null, { recording: null }, { data_status: "privacy_processing", recording: { frames_in_range: 5, audio_segments_in_range: 2 } }, { recording: { frames_in_range: "8", audio_segments_in_range: -1 } }])("treats unavailable, withheld and malformed data as unknown", value => {
    expect(recordingEvidence(value)).toEqual({ screen: "unknown", audio: "unknown" });
  });
  it("builds six contiguous elapsed-hour windows, including across midnight", () => {
    const windows = recentEvidenceWindows(new Date("2026-12-05T02:15:00Z"));
    expect(windows).toHaveLength(6);
    expect(windows[0]).toEqual({ start: "2026-12-04T20:15:00.000Z", end: "2026-12-04T21:15:00.000Z" });
    expect(windows[5].end).toBe("2026-12-05T02:15:00.000Z");
    expect(windows.every((w, i) => i === 0 || w.start === windows[i - 1].end)).toBe(true);
  });
});
