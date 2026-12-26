import { phasesToStart, recordedRunsAlone } from "./phase-schedule.js";
import type { ParallelMaximum } from "../state/phases-run.js";
import type { RecordedPlanPhase } from "../state/records.js";

export interface ParallelEstimate {
  groups: string[][];
  time: string;
  tokenIncrease: number;
}

/**
 * What each number of phases at once would save and cost, with what it was worked out from (Kiln
 * Follow Your Run UI AC-SETTINGS-02, AC-SETTINGS-03): `at_best` before the phases are planned,
 * `remaining` while any is left to start, `whole_plan` after that. `carryingOn` are the phases in
 * progress, which the figures count as done.
 */
export interface PhasesAtOnceEstimate { basis: "at_best" | "remaining" | "whole_plan"; 2: ParallelEstimate; 3: ParallelEstimate; carryingOn: string[] }

/** The plan the figures shown before the phases are planned are worked out for: six phases, none waiting for another. */
const AT_BEST_PLAN: readonly RecordedPlanPhase[] = Array.from({ length: 6 }, (_, index) => ({ id: String(index + 1), title: "", file: "", closed: false, repositories: [], waits: [] }));

/**
 * Both numbers' figures from one plan (technical design "Phases at Once").
 *
 *   phasesAtOnceEstimate([], new Set())  // { basis: "at_best", 2: { groups: [["1", "2"], ["3", "4"], ["5", "6"]], time: "Half the time", tokenIncrease: 6, … }, … }
 */
export function phasesAtOnceEstimate(plan: readonly RecordedPlanPhase[], started: ReadonlySet<string>, carryingOn: readonly string[] = []): PhasesAtOnceEstimate {
  const leaves = plan.filter(phase => !phase.splitInto);
  const left = leaves.some(phase => !phase.closed && !started.has(phase.id));
  const [basis, of, done]: [PhasesAtOnceEstimate["basis"], readonly RecordedPlanPhase[], ReadonlySet<string>] = !leaves.length ? ["at_best", AT_BEST_PLAN, new Set()]
    : left ? ["remaining", plan, started] : ["whole_plan", plan.map(phase => ({ ...phase, closed: false })), new Set()];
  return { basis, 2: estimateParallelPhases(of, done, 2), 3: estimateParallelPhases(of, done, 3), carryingOn: [...carryingOn] };
}

const TIME_SAVINGS = [[2, "Half the time"], [3, "A third less"], [4, "A quarter less"], [5, "A fifth less"], [10, "A tenth less"]] as const;

/** Simulate equal-length phases, with every finished or already started phase taken as done. */
export function estimateParallelPhases(plan: readonly RecordedPlanPhase[], alreadyStarted: ReadonlySet<string>, maximum: ParallelMaximum): ParallelEstimate {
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
  const time = saved === 0 ? "No change" : TIME_SAVINGS.find(([denominator]) => saved * denominator >= total)?.[1] ?? "Under a tenth less";
  return { groups, time, tokenIncrease: 2 * saved };
}
