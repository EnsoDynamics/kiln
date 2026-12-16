import { isAncestorOf } from "../plan/phase-ids.js";
import type { PhaseWaits } from "../plan/parallel-dependencies.js";
import type { ParallelMaximum } from "../state/phases-run.js";

export type RunsAlone =
  | { reason: "early_merge"; branch: string }
  | { reason: "merge_in"; phases: string[] }
  | { reason: "attended" };

interface SchedulePhase {
  id: string;
  waits?: PhaseWaits;
  runsAlone?: RunsAlone | undefined;
}

interface ScheduleState {
  maximum: 1 | ParallelMaximum;
  done: ReadonlySet<string>;
  holding: ReadonlySet<string>;
}

/** Decide starts in plan order. A ready solo phase is a barrier until it can have the run to itself. */
export function phasesToStart(leaves: readonly SchedulePhase[], { maximum, done, holding }: ScheduleState): string[] {
  if (holding.size >= maximum || leaves.some(phase => holding.has(phase.id) && phase.runsAlone)) return [];
  if (maximum === 1) {
    const next = leaves.find(phase => !done.has(phase.id));
    return next ? [next.id] : [];
  }

  const starts: string[] = [];
  const ids = new Set(leaves.map(phase => phase.id));
  let everyEarlierDone = true;
  for (const phase of leaves) {
    if (done.has(phase.id)) continue;
    // A record saved before strict waits were recorded has no dependency evidence yet.
    const ready = phase.waits === undefined || phase.waits === "every_earlier"
      ? everyEarlierDone
      : phase.waits.every(id => done.has(id) || !ids.has(id));
    everyEarlierDone = false;
    if (!ready || holding.has(phase.id)) continue;
    if (phase.runsAlone) return starts.length + holding.size === 0 ? [phase.id] : starts;
    starts.push(phase.id);
    if (starts.length + holding.size === maximum) break;
  }
  return starts;
}

export function recordedRunsAlone(phase: { earlyMerge?: string; attended?: string; mergePrerequisites?: string[] }): RunsAlone | undefined {
  if (phase.earlyMerge !== undefined) return { reason: "early_merge", branch: phase.earlyMerge.split(",", 1)[0]!.trim() };
  if (phase.mergePrerequisites?.length) return { reason: "merge_in", phases: phase.mergePrerequisites };
  if (phase.attended !== undefined) return { reason: "attended" };
  return undefined;
}

/** A split activity goes on holding its first leaf while the other new leaves stay in the plan. */
export function startedLeafIds(leaves: readonly SchedulePhase[], activityIds: readonly string[]): Set<string> {
  return new Set(activityIds.flatMap(id => {
    const leaf = leaves.find(phase => phase.id === id || isAncestorOf(id, phase.id));
    return leaf ? [leaf.id] : [];
  }));
}
