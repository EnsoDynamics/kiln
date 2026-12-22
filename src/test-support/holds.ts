// Test helpers for the takeover record's holds (Kiln Parallel Phases, Data Models).
import { allHolds, type LiveControl } from "../live/holds.js";
import type { TakeoverHold } from "../live/target.js";

/** The one hold a one-at-a-time run's record carries, or undefined when it carries none. */
export function soleHold(holder: { liveControl?: LiveControl | undefined }): TakeoverHold | undefined {
  const holds = allHolds(holder);
  if (holds.length > 1) throw new Error(`Expected at most one hold, found ${holds.length}.`);
  return holds[0];
}

/** A takeover record holding one hold, keyed by its target's activity. */
export const holding = (takeover: TakeoverHold, revision = 1): LiveControl => ({ version: 2, revision, holds: { [takeover.target.activityKey]: takeover } });
