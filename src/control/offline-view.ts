// What a saved snapshot says once no Kiln is running for the PRD (Kiln Run It Again AC-LIVE-01).
// The snapshot is what the last Kiln showed. When that Kiln was killed, it still says its sessions
// run, and nothing written since says otherwise, so the work it was on reads as interrupted: left
// part-way, for the next Kiln to pick up. That makes no claim about the process itself.

import { HEADER_ORDER, type HeaderPhaseState, type HeaderView } from "../engine/parallel-view.js";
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
  if (header.state?.runStop) return header;
  const kind = HEADER_ORDER.find(one => phases.some(phase => phase.headerState === one));
  // With one phase in progress and nothing interrupted, the header has no state of its own, as before.
  if (!kind || !header.state && kind !== "interrupted") return header;
  const named = phases.filter(phase => phase.headerState === kind).map(phase => phase.phaseId);
  const title = named.length === 1 ? view.phases.find(row => row.id === named[0])?.title : undefined;
  const stoppedAt = kind === header.state?.kind ? header.state.stoppedAt : undefined;
  return { ...header, state: { kind, phases: named, inProgress: phases.length, ...(stoppedAt ? { stoppedAt } : {}), ...(title ? { title } : {}) } };
}

/**
 * The last Kiln's snapshot as `kiln status` reports it with no Kiln running: every activity, phase
 * and requirements stage it showed under way reads interrupted, and the header follows from them.
 *
 *   offlineView(view).afterDelivery?.merge?.state  // "interrupted", where the saved one says "running"
 */
export function offlineView(view: Snapshot): Snapshot {
  const inProgress = view.inProgress?.map(interruptedPhase);
  const { merge, planPush } = view.afterDelivery ?? {};
  const { unconfirmed: _unconfirmed, deliveryActivity: _deliveryActivity, ...current } = view.current ?? {}; void _unconfirmed; void _deliveryActivity;
  return { ...view,
    // An earlier Kiln's saved snapshot has only what that Kiln wrote.
    ...((view.phases as PhaseView[] | undefined) ? { phases: view.phases.map(interruptedRow) } : {}),
    ...(view.activities ? { activities: view.activities.map(interruptedRow) } : {}),
    ...(view.current ? { current: current as NonNullable<Snapshot["current"]> } : {}),
    ...(view.continuation?.preparation ? { continuation: { ...view.continuation, preparation: { ...view.continuation.preparation, active: false } } } : {}),
    ...(view.requirements ? { requirements: { ...view.requirements, rows: view.requirements.rows.map(interruptedStage) } } : {}),
    ...(view.afterDelivery ? { afterDelivery: { ...view.afterDelivery, ...(merge && underWay(merge.state) ? { merge: { ...merge, state: "interrupted" as const } } : {}), ...(planPush && underWay(planPush.state) ? { planPush: { ...planPush, state: "interrupted" as const } } : {}) } } : {}),
    ...(inProgress ? { inProgress } : {}),
    ...(view.header && inProgress ? { header: headerOver(view.header, inProgress, view) } : {}),
  };
}
