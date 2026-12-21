import { thresholdWithPhases } from "../models/thresholds.js";
import { phasesToStart, recordedRunsAlone } from "./phase-schedule.js";
import type { ParallelMaximum } from "../state/phases-run.js";
import type { RecordedPlanPhase } from "../state/records.js";

export type EstimateFallback = { thresholds: number[] } | { thresholds?: undefined };

export interface ParallelEstimate {
  groups: string[][];
  phases: { together: number; total: number };
  time: string;
  tokenIncrease: number;
  fallback?: EstimateFallback;
}

const TIME_SAVINGS = [[2, "Half the time"], [3, "A third less"], [4, "A quarter less"], [5, "A fifth less"], [10, "A tenth less"]] as const;

/** Simulate equal-length phases, with every finished or already started phase taken as done. */
export function estimateParallelPhases(plan: readonly RecordedPlanPhase[], alreadyStarted: ReadonlySet<string>, maximum: ParallelMaximum, fallbackThresholds?: ReadonlySet<number>): ParallelEstimate {
  const leaves = plan.filter(phase => !phase.splitInto).map(phase => ({ ...phase, runsAlone: phase.runsAlone ?? recordedRunsAlone(phase) }));
  const done = new Set(leaves.filter(phase => phase.closed || alreadyStarted.has(phase.id)).map(phase => phase.id));
  const total = leaves.length - done.size;
  const groups: string[][] = [];
  const holding = new Set<string>();
  while (done.size < leaves.length) {
    const group = phasesToStart(leaves, { maximum, done, holding });
    if (!group.length) throw new Error("The phase estimate has dependencies that cannot be scheduled.");
    groups.push(group);
    for (const id of group) done.add(id);
  }

  const saved = total - groups.length;
  const together = groups.reduce((count, group) => count + (group.length > 1 ? group.length : 0), 0);
  const time = saved === 0 ? "No change" : TIME_SAVINGS.find(([denominator]) => saved * denominator >= total)?.[1] ?? "Under a tenth less";
  const shared = fallbackThresholds?.size === 1 ? [...fallbackThresholds][0] : undefined;
  const fallback = shared === undefined ? {} : { thresholds: Array.from({ length: maximum }, (_, index) => thresholdWithPhases(shared, maximum - index)) };
  return { groups, phases: { together, total }, time, tokenIncrease: 2 * saved, ...(fallbackThresholds === undefined ? {} : { fallback }) };
}
