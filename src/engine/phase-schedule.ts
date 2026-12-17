import { isAncestorOf } from "../plan/phase-ids.js";
import type { PhaseWaits } from "../plan/parallel-dependencies.js";
import type { AgentId } from "../state/agent-ids.js";
import type { ParallelMaximum } from "../state/phases-run.js";
import type { PrdRecord } from "../state/records.js";

export type RunsAlone =
  | { reason: "early_merge"; branch: string }
  | { reason: "merge_in"; phases: string[] }
  | { reason: "attended" };

interface SchedulePhase {
  id: string;
  waits?: PhaseWaits;
  runsAlone?: RunsAlone | undefined;
}

/** What keeps the whole run from starting a phase (Kiln Parallel Phases, "What holds the run"). */
export type RunHold = "pause" | "run_stop" | "billing" | "exit" | "restart";

/** Why a phase that hasn't started isn't running, and the phases the reason names. */
export type ScheduleWait =
  | { reason: "waits_for"; phases: string[] }
  | { reason: "run_held"; hold: RunHold }
  | { reason: "waits_to_run_alone"; phases: string[] }
  | { reason: "behind_runs_alone"; phase: string }
  | { reason: "no_place" }
  | { reason: "account_at_limit"; agentId: AgentId };

interface ScheduleState {
  maximum: 1 | ParallelMaximum;
  done: ReadonlySet<string>;
  /** The leaves that hold a place: for a phase that split itself, the part its check judges. */
  holding: ReadonlySet<string>;
  /** The ones of those that have the run to themselves: they work in the PRD's worktree. */
  alone?: ReadonlySet<string>;
  held?: RunHold | undefined;
  /** The accounts at their usage limit, each by its agent: a phase whose launch would land on one isn't started onto it. */
  atLimit?: ReadonlySet<AgentId>;
  /** The agent a phase's launch would choose now. Asked only about a phase that would otherwise start in its own workspace. */
  forecast?: (phaseId: string) => AgentId;
}

export interface Schedule {
  starts: string[];
  waits: Map<string, ScheduleWait>;
}

/**
 * The phases to start now, in plan order, and for every other phase that hasn't started the one
 * reason it isn't running (Kiln Parallel Phases, "The Schedule"). A phase that runs alone is a
 * barrier once it can start, until it has the run to itself; one already running beside others, as
 * a split phase's part can be, never becomes one.
 *
 *   schedulePhases(leaves, { maximum: 2, done: new Set(["1"]), holding: new Set(["2"]) })
 *   // { starts: ["3"], waits: Map { "4" => { reason: "waits_for", phases: ["2"] } } }
 */
export function schedulePhases(leaves: readonly SchedulePhase[], { maximum, done, holding, alone = new Set(), held, atLimit, forecast }: ScheduleState): Schedule {
  const starts: string[] = [];
  const waits = new Map<string, ScheduleWait>();
  const ids = new Set(leaves.map(phase => phase.id));
  let barrier = leaves.find(phase => holding.has(phase.id) && alone.has(phase.id))?.id;
  const earlier: string[] = [];
  for (const phase of leaves) {
    if (done.has(phase.id)) continue;
    const unfinished = maximum === 1 && holding.size === 0
      // One at a time with nothing in progress goes in plan order, whatever the dependencies say.
      ? earlier.slice(0, 1)
      // A record saved before strict waits were recorded has no dependency evidence yet.
      : phase.waits === undefined || phase.waits === "every_earlier" ? [...earlier] : phase.waits.filter(id => ids.has(id) && !done.has(id));
    earlier.push(phase.id);
    if (holding.has(phase.id)) continue;
    if (unfinished.length) waits.set(phase.id, { reason: "waits_for", phases: unfinished });
    else if (held) waits.set(phase.id, { reason: "run_held", hold: held });
    else if (barrier !== undefined) waits.set(phase.id, { reason: "behind_runs_alone", phase: barrier });
    else if (phase.runsAlone && maximum > 1) {
      barrier = phase.id;
      const beside = [...holding, ...starts];
      if (beside.length) waits.set(phase.id, { reason: "waits_to_run_alone", phases: beside });
      else starts.push(phase.id);
    }
    else if (starts.length + holding.size >= maximum) waits.set(phase.id, { reason: "no_place" });
    else {
      const agentId = maximum > 1 && atLimit?.size ? forecast?.(phase.id) : undefined;
      // Held back it holds no place, so the next phase that can start takes it (Kiln Parallel Phases, "Held back for an account").
      if (agentId !== undefined && atLimit!.has(agentId)) waits.set(phase.id, { reason: "account_at_limit", agentId });
      else starts.push(phase.id);
    }
  }
  return { starts, waits };
}

/** {@link schedulePhases}, for a reader that needs only what starts. */
export function phasesToStart(leaves: readonly SchedulePhase[], state: ScheduleState): string[] {
  return schedulePhases(leaves, state).starts;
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

/** A parallel phase has started in this execution, which fixes how the rest of the run works (Kiln Parallel Phases, "The plan"). */
export function parallelHasStarted(record: PrdRecord): boolean {
  return Object.values(record.phases).some(facts => facts.parallel?.startedAt !== undefined && facts.parallel.executionId === record.executionId);
}
