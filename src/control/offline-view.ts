// What a saved snapshot says once no Kiln is running for the PRD (Kiln Run It Again AC-LIVE-01).
// The snapshot is what the last Kiln showed. When that Kiln was killed, it still says its sessions
// run, and nothing written since says otherwise, so the work it was on reads as interrupted: left
// part-way, for the next Kiln to pick up. That makes no claim about the process itself.

import { HEADER_ORDER, type HeaderPhaseState, type HeaderView } from "../engine/parallel-view.js";
import { isPhaseKey } from "../state/activity-keys.js";
import type { PhaseInProgressView, PhaseView, RequirementsRow, Snapshot } from "../engine/snapshot.js";

/** The states that say Kiln is on it now, which no Kiln is. */
const underWay = (state: string) => state === "running" || state === "pausing" || state === "unconfirmed";
const stopped = (state: HeaderPhaseState): HeaderPhaseState => underWay(state) ? "interrupted" : state;

function interruptedRow(row: PhaseView): PhaseView {
  if (row.state !== "implementing") return row;
  const { unconfirmed: _unconfirmed, ...rest } = row; void _unconfirmed;
  const file = rest.file === undefined ? undefined
    : row.kind === "merge" ? rest.file.replace(/(^| · )merging /, "$1merge ")
    : row.kind === "plan_push" ? rest.file.replace(/(^| · )pushing /, "$1push ") : rest.file;
  return { ...rest, ...(file === undefined ? {} : { file }), state: "next", interrupted: true };
}

function interruptedStage(row: RequirementsRow): RequirementsRow {
  if (row.state !== "running") return row;
  const { unconfirmed: _unconfirmed, ...rest } = row; void _unconfirmed;
  return { ...rest, state: "next", interrupted: true };
}

/** A phase as a restart leaves it before it is picked up: no session of its own, with the steps its last one reached. */
function interruptedPhase(phase: PhaseInProgressView): PhaseInProgressView {
  const headerState = stopped(phase.headerState);
  if (headerState === phase.headerState) return phase;
  const { current, ...rest } = phase;
  return { ...rest, headerState, ...(phase.state === "working" ? { state: "interrupted" as const } : {}), ...(current?.steps ? { steps: current.steps } : {}) };
}

/** The header ranked again over its phases' states now. A stop of the whole run stands as it was. */
function headerOver(header: HeaderView, phases: PhaseInProgressView[], view: Snapshot): HeaderView {
  const kind = HEADER_ORDER.find(one => phases.some(phase => phase.headerState === one));
  if (!kind || !header.state || header.state.runStop) return header;
  const named = phases.filter(phase => phase.headerState === kind).map(phase => phase.phaseId);
  const stoppedAt = kind === header.state.kind ? header.state.stoppedAt : undefined;
  return { ...header, state: { kind, phases: named, inProgress: phases.length, ...(stoppedAt ? { stoppedAt } : {}), ...titled(view, named) } };
}

const titled = (view: Snapshot, named: string[]) => { const title = named.length === 1 ? view.phases.find(row => row.id === named[0])?.title : undefined; return title ? { title } : {}; };

/**
 * The header of a run with one phase in progress and In parallel chosen, whose snapshot lists no
 * `inProgress` and gives the header no state: today's words name what the run was doing, so a phase
 * being implemented or paused by then reads interrupted. One that waited, stopped or had finished
 * pausing says so in those words already.
 */
function headerAlone(header: HeaderView, rows: PhaseView[], view: Snapshot): HeaderView {
  const { feature, liveControl } = view;
  const pauseNow = liveControl?.pauseNow;
  const at = feature.underlyingState ?? feature.state;
  const pausing = !!pauseNow && !pauseNow.releasedAt && at === "needs_you";
  if (header.state || !pausing && at !== "implementing" || pauseNow?.releasedAt) return header;
  // A preflight that comes before the phase is no phase of its own: the phase it was for is named.
  const plan = rows.filter(row => isPhaseKey(row.id));
  const id = [feature.currentPhaseId, view.current?.phaseId].find(isPhaseKey) ?? (plan.find(row => row.interrupted) ?? plan.find(row => row.state === "next"))?.id;
  if (id === undefined) return header;
  return { ...header, state: { kind: "interrupted", phases: [id], inProgress: 1, ...titled(view, [id]) } };
}

/**
 * The last Kiln's snapshot as `kiln status` reports it with no Kiln running: every activity, phase
 * and requirements stage it showed under way reads interrupted, and the header follows from them.
 *
 *   offlineView(view).afterDelivery?.merge?.state  // "interrupted", where the saved one says "running"
 */
export function offlineView(view: Snapshot): Snapshot {
  const inProgress = view.inProgress?.map(interruptedPhase);
  const phases = (view.phases as PhaseView[] | undefined)?.map(interruptedRow);
  const { merge, planPush } = view.afterDelivery ?? {};
  const { unconfirmed: _unconfirmed, deliveryActivity: _deliveryActivity, ...current } = view.current ?? {}; void _unconfirmed; void _deliveryActivity;
  return { ...view,
    // An earlier Kiln's saved snapshot has only what that Kiln wrote.
    ...(phases ? { phases } : {}),
    ...(view.activities ? { activities: view.activities.map(interruptedRow) } : {}),
    ...(view.current ? { current: current as NonNullable<Snapshot["current"]> } : {}),
    ...(view.continuation?.preparation ? { continuation: { ...view.continuation, preparation: { ...view.continuation.preparation, active: false } } } : {}),
    ...(view.requirements ? { requirements: { ...view.requirements, rows: view.requirements.rows.map(interruptedStage) } } : {}),
    ...(view.afterDelivery ? { afterDelivery: { ...view.afterDelivery, ...(merge && underWay(merge.state) ? { merge: { ...merge, state: "interrupted" as const } } : {}), ...(planPush && underWay(planPush.state) ? { planPush: { ...planPush, state: "interrupted" as const } } : {}) } } : {}),
    ...(inProgress ? { inProgress } : {}),
    ...(view.parallelHeader ? { parallelHeader: inProgress ? headerOver(view.parallelHeader, inProgress, view) : headerAlone(view.parallelHeader, phases ?? [], view) } : {}),
  };
}
