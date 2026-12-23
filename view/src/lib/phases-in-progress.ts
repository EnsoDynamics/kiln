// The run's page while phases run side by side (Kiln Parallel Phases AC-PAGE-01): which page
// shows the cards, and one phase's view of the snapshot, so a card or a phase page reads its own
// phase's `current`, `needsYou`, `waiting` and live controls with the screens built for one phase.

import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";

export const BILLING_LAUNCH_HOLD = "This phase’s launch waits for the run’s billing approval.";

/** Whether the run's page shows a card per phase: more than one phase holds a place, or one does while the whole run is stopped or couldn't be read again. */
export function showsCards(snapshot: Snapshot): boolean {
  const count = snapshot.inProgress?.length ?? 0;
  return count > 1 || count > 0 && (!!snapshot.runStops?.length || !!snapshot.restartReviewCheckFailed);
}

/** The phase in progress a phase page is about, by its id or its key. */
export const phaseInProgress = (snapshot: Snapshot, id: string): PhaseInProgressView | undefined =>
  snapshot.inProgress?.find(phase => phase.phaseId === id || phase.key === id);

/**
 * The snapshot as one phase in progress sees it: its own current session, stop or wait and live
 * controls in place of the shown phase's, and the feature state its own.
 *
 *   phaseSnapshot(snapshot, entry).needsYou?.phaseId  // entry.phaseId when it needs you
 */
export function phaseSnapshot(snapshot: Snapshot, entry: PhaseInProgressView): Snapshot {
  const state = entry.needsYou ? "needs_you" : entry.waiting ? "waiting" : "implementing";
  const { current: _current, needsYou: _needsYou, waiting: _waiting, liveControl: _live, ...rest } = snapshot;
  void _current; void _needsYou; void _waiting; void _live;
  return {
    ...rest,
    feature: { ...snapshot.feature, state, currentPhaseId: entry.phaseId },
    ...(entry.current ? { current: entry.current } : {}),
    ...(entry.needsYou ? { needsYou: entry.needsYou } : {}),
    ...(entry.waiting ? { waiting: entry.waiting } : {}),
    ...(entry.liveControl ? { liveControl: entry.liveControl } : {}),
  };
}
