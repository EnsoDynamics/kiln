import { isAncestorOf } from "../plan/phase-ids.js";
import type { PhaseWaits } from "../plan/parallel-dependencies.js";
import type { AgentId } from "../state/agent-ids.js";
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
export type RunHold = "pause" | "run_stop" | "billing" | "exit" | "restart" | "recovery" | "preflight";

/** Why a phase that hasn't started isn't running, and the phases the reason names. */
export type ScheduleWait =
  | { reason: "waits_for"; phases: string[] }
  | { reason: "run_held"; hold: RunHold }
  | { reason: "waits_to_run_alone"; phases: string[] }
  | { reason: "behind_runs_alone"; phase: string }
  | { reason: "no_place" }
  | { reason: "account_at_limit"; agentId: AgentId };

interface ScheduleState {
  /** At most this many phases hold a place; 1 is One at a time. */
  maximum: number;
  done: ReadonlySet<string>;
  /** The leaves that hold a place: for a phase that split itself, the part its check judges. */
  holding: ReadonlySet<string>;
  /** The ones of those that have the run to themselves: they work in the PRD's worktree. */
  alone?: ReadonlySet<string>;
  held?: RunHold | undefined;
  /** The accounts at their usage limit, each by its agent: a phase whose launch would land on one isn't started onto it. */
  atLimit?: ReadonlySet<AgentId>;
  /**
   * The agent a phase's launch would choose now, beside the phases that hold a place and `decided`,
   * those this pass has already decided to start, each on the agent its own forecast named. Asked
   * about phases eligible for their own workspace. When every place is held, a known account
   * limit still takes precedence over waiting for a place.
   */
  forecast?: (phaseId: string, decided: readonly { id: string; agentId: AgentId }[]) => AgentId;
}

export interface Schedule {
  starts: string[];
  waits: Map<string, ScheduleWait>;
  /** The agent the forecast named for each phase this pass starts, where it was asked. */
  agents: Map<string, AgentId>;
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
  const agents = new Map<string, AgentId>();
  const ids = new Set(leaves.map(phase => phase.id));
  let barrier = leaves.find(phase => holding.has(phase.id) && alone.has(phase.id))?.id;
  const earlier: string[] = [];
  const decided = () => starts.flatMap(id => agents.has(id) ? [{ id, agentId: agents.get(id)! }] : []);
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
    else if (barrier !== undefined) {
      // One that would start in its own workspace says first that its account is at its limit (AC-PAGE-04, row 2 ahead of row 4).
      const agentId = !phase.runsAlone && maximum > 1 && atLimit?.size ? forecast?.(phase.id, decided()) : undefined;
      waits.set(phase.id, agentId !== undefined && atLimit!.has(agentId) ? { reason: "account_at_limit", agentId } : { reason: "behind_runs_alone", phase: barrier });
    }
    else if (phase.runsAlone && maximum > 1) {
      barrier = phase.id;
      const beside = [...holding, ...starts];
      if (beside.length) waits.set(phase.id, { reason: "waits_to_run_alone", phases: beside });
      else starts.push(phase.id);
    }
    else {
      const full = starts.length + holding.size >= maximum;
      const agentId = maximum > 1 && (!full || atLimit?.size) ? forecast?.(phase.id, decided()) : undefined;
      // Held back it holds no place, so the next phase that can start takes it (Kiln Parallel Phases, "Held back for an account").
      if (agentId !== undefined && atLimit?.has(agentId)) waits.set(phase.id, { reason: "account_at_limit", agentId });
      else if (full) waits.set(phase.id, { reason: "no_place" });
      else {
        starts.push(phase.id);
        if (agentId !== undefined) agents.set(phase.id, agentId);
      }
    }
  }
  return { starts, waits, agents };
}

/**
 * How many phases the next activity would have beside it on each agent, itself included (Kiln
 * Parallel Phases AC-THRESH-02, "For the next activity on the card"): the phases in progress it
 * needn't wait for, at most one fewer than the maximum. `next` undefined is work that waits for
 * every phase in progress: an activity that isn't a phase, a phase that runs alone, or anything
 * while a phase that runs alone holds a place.
 *
 *   phasesBesideNext(leaves, "3", [{ id: "1", agentId: "claude_code" }, { id: "2", agentId: "claude_code" }], 2)
 *   // { claude_code: 2 } when phase 3 waits for neither; {} when it waits for both
 */
export function phasesBesideNext(leaves: readonly SchedulePhase[], next: string | undefined, placed: readonly { id: string; agentId: AgentId }[], maximum: number): Partial<Record<AgentId, number>> {
  const index = leaves.findIndex(leaf => leaf.id === next);
  const leaf = leaves[index];
  const waitsFor = (id: string) => {
    if (!leaf) return true;
    if (leaf.waits === undefined || leaf.waits === "every_earlier") return leaves.findIndex(one => one.id === id) < index;
    return leaf.waits.some(named => named === id || isAncestorOf(named, id));
  };
  const phases: Partial<Record<AgentId, number>> = {};
  for (const one of placed) if (!waitsFor(one.id)) phases[one.agentId] = Math.min((phases[one.agentId] ?? 1) + 1, maximum);
  return phases;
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

/**
 * The phases still to build that wait for one and for nothing else, in plan order: the ones that
 * start once a person goes on without it (Kiln Follow Your Run UI AC-WAIVE-02).
 *
 *   phasesWaitingFor([{ id: "3" }, { id: "4", waits: [] }, { id: "5", waits: ["3"] }, { id: "6", waits: ["3", "4"] }], "3", new Set())  // ["5"]
 */
export function phasesWaitingFor(leaves: readonly SchedulePhase[], id: string, done: ReadonlySet<string>): string[] {
  const at = leaves.findIndex(leaf => leaf.id === id);
  const covers = (one: string, leaf: string) => one === leaf || isAncestorOf(one, leaf);
  return leaves.filter((leaf, index) => {
    if (index <= at || done.has(leaf.id)) return false;
    const waits = leaf.waits === undefined || leaf.waits === "every_earlier" ? leaves.slice(0, index).map(one => one.id) : leaf.waits;
    return waits.some(one => covers(one, id)) && !leaves.some(other => other.id !== id && !done.has(other.id) && waits.some(one => covers(one, other.id)));
  }).map(leaf => leaf.id);
}
