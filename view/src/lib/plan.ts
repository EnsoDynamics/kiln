// What a row of the plan shows beyond what the snapshot's plan carries (Kiln Follow Your Run UI
// AC-PLAN-01, AC-KEEP-01): the phase, stage or audit behind it, its look, and its facts.

import type { PlanRowState, PlanRowView } from "../../../src/engine/run-view.js";
import type { PhaseView, RequirementsRow, Snapshot } from "../../../src/engine/snapshot.js";
import type { CircleTone } from "../components/PhaseCircle.svelte";
import type { IconName } from "../components/Icon.svelte";
import type { PillTone } from "../components/Pill.svelte";
import { shortDuration, timingAt } from "./time.js";

/** The requirements row or the phase, audit, preflight or merge a plan row stands for. */
export function rowSource(snapshot: Snapshot, row: PlanRowView): { stage?: RequirementsRow; phase?: PhaseView } {
  if (!row.source) return {};
  const { list, id } = row.source;
  if (list === "requirements") {
    const stage = [...(snapshot.requirements?.rows ?? []), ...(snapshot.plan?.requirementRows ?? [])].find(one => (one.activityId ?? one.key) === id);
    return stage ? { stage } : {};
  }
  if (list === "documents") return {};
  // A phase's own row in the plan, with what its activity adds.
  const planned = [...snapshot.phases, ...(snapshot.plan?.plannedPhases ?? [])].find(one => one.id === id);
  const activity = snapshot.activities?.find(one => one.id === id);
  return planned || activity ? { phase: { ...planned, ...activity } as PhaseView } : {};
}

/** Every requirements session's row: the plan's, and those with no row in it. */
export const stageRows = (snapshot: Snapshot): RequirementsRow[] => [...(snapshot.requirements?.rows ?? []), ...(snapshot.plan?.requirementRows ?? []), ...(snapshot.endedStages ?? [])];

/** The work an address names. A phase its session split goes by the first of its parts, which that session is shown as. */
export function addressed(snapshot: Snapshot, key: string): string {
  const part = snapshot.phases.find(row => row.id === key && row.state === "split")?.splitInto?.[0];
  return part === undefined ? key : addressed(snapshot, part);
}

/**
 * What the session page of one piece of work reads its facts from: the activity, or a requirements
 * stage in the same shape, `execution` naming the earlier run that ran it.
 *
 *   sessionRow(snapshot, "req-a1", "exec-1")?.details  // that run's session
 */
export function sessionRow(snapshot: Snapshot, key: string, execution?: string): PhaseView | undefined {
  const activity = (snapshot.activities ?? snapshot.phases).find(row => row.id === key);
  if (activity) return activity;
  const stage = stageRows(snapshot).find(row => row.activityId !== undefined && `req-${row.activityId}` === key && row.execution === execution);
  if (!stage) return undefined;
  const { title, state, details, timing, launchDecision, model, waivedChecks } = stage;
  return { id: key, title, file: "", finishedByPerson: false, state: state === "running" ? "implementing" : state, ...(details ? { details } : {}), ...(timing ? { timing } : {}), ...(launchDecision ? { launchDecision } : {}), ...(model ? { model } : {}), ...(waivedChecks ? { waivedChecks } : {}), ...(stage.execution ? { executionId: stage.execution } : {}) };
}

/** The other sessions one row of the plan covers: every preflight, or the pull request's session and the merge's. */
export function relatedSessions(snapshot: Snapshot, key: string): PhaseView[] {
  const rows = snapshot.activities ?? [];
  const kind = rows.find(row => row.id === key)?.kind;
  const kinds = kind === "preflight" ? ["preflight"] : kind === "final_delivery" || kind === "merge" ? ["final_delivery", "merge"] : [];
  return rows.filter(row => row.id !== key && row.details && kinds.includes(row.kind ?? ""));
}

export interface PlanRowLook { circle: CircleTone; pill: PillTone; icon?: IconName; spin?: true }
const LOOKS: Record<PlanRowState, PlanRowLook> = {
  done: { circle: "done", pill: "green-tint", icon: "check" },
  running: { circle: "implementing", pill: "red", icon: "spinner", spin: true },
  merging: { circle: "implementing", pill: "red", icon: "spinner", spin: true },
  pausing: { circle: "amber", pill: "amber-outline", icon: "spinner", spin: true },
  needs_you: { circle: "amber", pill: "amber", icon: "warning" },
  unconfirmed: { circle: "amber", pill: "amber-outline" },
  interrupted: { circle: "amber", pill: "amber-outline" },
  paused: { circle: "next", pill: "strong-outline", icon: "pause" },
  waiting: { circle: "next", pill: "strong-outline", icon: "clock" },
  next: { circle: "next", pill: "strong-outline" },
  planned: { circle: "planned", pill: "dashed" },
  skipped: { circle: "planned", pill: "dashed" },
  split: { circle: "split", pill: "outline" },
};
const MOVES: ReadonlySet<PlanRowState> = new Set(["running", "merging", "pausing", "waiting", "unconfirmed", "next"]);

/** A row's circle and pill. `ended`: a pause's session has ended, so nothing of it spins (Kiln Run It Again AC-LIVE-01). With the connection lost, a state that can move on by itself is only the last known one and nothing spins. */
export function planRowLook(row: PlanRowView, connected: boolean, ended = false): PlanRowLook & { text: string } {
  const look = LOOKS[row.state];
  if (!connected && MOVES.has(row.state)) return { circle: look.circle === "implementing" ? "amber" : look.circle, pill: "amber-outline", text: `Last known: ${row.pill}` };
  if (ended) return { circle: look.circle, pill: look.pill, text: row.pill };
  return { ...look, text: row.pill };
}

/** How long a row's sessions have run and, a minute or more, how long it stood still; nothing for a row that hasn't started. */
export function rowTimes(row: PlanRowView, now: number): { running?: string; waited?: string } {
  if (row.timing) {
    const { running, waiting } = timingAt(row.timing, now);
    return { running: shortDuration(running), ...(waiting >= 60_000 ? { waited: shortDuration(waiting) } : {}) };
  }
  if (row.runningMs !== undefined) return { running: shortDuration(row.runningMs) };
  if (row.startedAt && row.doneAt) return { running: shortDuration(Date.parse(row.doneAt) - Date.parse(row.startedAt)) };
  // Work still open, on a snapshot published without timings.
  if (row.startedAt && ["running", "pausing", "waiting", "interrupted"].includes(row.state)) return { running: shortDuration(now - Date.parse(row.startedAt)) };
  return {};
}
