import type { SessionRun } from "../state/records.js";

/** Execution time, including tools, versus time with no recorded execution. */
export interface Timing {
  runningMs: number;
  waitingMs: number;
  asOf: string;
  advancing?: "running" | "waiting";
  /** How much of the waiting was for a usage limit; the rest was for the person or for Kiln. */
  usageMs?: number;
  /** It waits for one now, so that part grows. */
  waitsForUsage?: true;
}

/** A run as the times read it, with whether the usage limit that refused it was waited out. */
export type TimedRun = Pick<SessionRun, "startedAt" | "endedAt" | "interruptedAt" | "limitRefusal"> & { cause?: SessionRun["cause"]; waited?: { until?: string } };

/**
 * How long work waited for usage: from the end of each run a usage limit refused to the next run's start, or to `until` while it
 * still waits. A refusal that stopped the work for the person is no wait: `waited` marks the ones that were, and when one became
 * such a stop. A run saved before Kiln marked them waited when Kiln itself resumed it.
 */
export function usageWaitMs(runs: TimedRun[], until: string, waits: boolean): number {
  const ordered = [...runs].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  return ordered.reduce((sum, run, index) => {
    const next = ordered[index + 1];
    const to = run.waited ? run.waited.until ?? next?.startedAt ?? (waits ? until : undefined) : next ? next.cause === "limit_resume" ? next.startedAt : undefined : waits ? until : undefined;
    return !run.limitRefusal || !to ? sum : sum + Math.max(0, Date.parse(to) - Date.parse(run.endedAt ?? run.limitRefusal.at));
  }, 0);
}

export function runTiming(runs: Pick<SessionRun, "startedAt" | "endedAt" | "interruptedAt">[], from: string, until: string, advancing?: Timing["advancing"]): Timing {
  const start = Date.parse(from);
  const end = Math.max(start, Date.parse(until));
  const intervals = runs.map(run => [
    Math.max(start, Date.parse(run.startedAt)),
    Math.min(end, Date.parse(run.interruptedAt ?? run.endedAt ?? until)),
  ]).sort((a, b) => a[0]! - b[0]!);
  let through = start;
  let runningMs = 0;
  for (const [left, right] of intervals) {
    runningMs += Math.max(0, right! - Math.max(through, left!));
    through = Math.max(through, right!);
  }
  return { runningMs, waitingMs: end - start - runningMs, asOf: until, ...(advancing ? { advancing } : {}) };
}
