// The run's page while phases run side by side (Kiln Parallel Phases AC-PAGE-01): which page
// shows the cards, and one phase's view of the snapshot, so a card or a phase page reads its own
// phase's `current`, `needsYou`, `waiting` and live controls with the screens built for one phase.

import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";

export const BILLING_LAUNCH_HOLD = "This phase’s launch waits for the run’s billing approval.";

/** Whether the run's page shows a card per phase: more than one phase holds a place, or one does while the whole run is stopped. */
export function showsCards(snapshot: Snapshot): boolean {
  const count = snapshot.inProgress?.length ?? 0;
  return count > 1 || count > 0 && !!snapshot.runStops?.length;
}

/** What a card of stopped, paused or waiting work is drawn from. */
export type CardEntry = Pick<PhaseInProgressView, "phaseId" | "key" | "state" | "headerState"> & Partial<Pick<PhaseInProgressView, "needsYou" | "waiting" | "steps" | "launchHeldByBilling" | "resumeHeldBy">>;

/** The stop, pause or wait of a run that does one thing at a time, as the entry its card is drawn from. */
export function onlyStop(snapshot: Snapshot): CardEntry | undefined {
  const { needsYou, waiting } = snapshot;
  const pauseNow = snapshot.liveControl?.pauseNow;
  if (needsYou) return { phaseId: needsYou.phaseId, key: needsYou.phaseId, state: "needs_you", headerState: pauseNow ? pauseNow.phase === "paused" && pauseNow.releasedAt ? "paused" : "pausing" : "needs_you", needsYou };
  if (waiting) return { phaseId: waiting.phaseId, key: waiting.phaseId, state: "waiting", headerState: "waiting", waiting };
  return undefined;
}

/** The phase in progress a phase page is about, by its id or its key. */
export const phaseInProgress = (snapshot: Snapshot, id: string): PhaseInProgressView | undefined =>
  snapshot.inProgress?.find(phase => phase.phaseId === id || phase.key === id);

/**
 * A snapshot with its terminal commands taken out, for a page that has lost Kiln: Kiln may still have
 * the conversation open, and a second session on it would collide with Kiln's own.
 */
export function withoutCommands(snapshot: Snapshot): Snapshot {
  const { needsYou, requirements } = snapshot;
  const terminalSpendingReason = `Reconnect to see this command. If Kiln is closed, \`kiln status ${snapshot.feature.prdFolder}\` gives it.`;
  const strip = <T extends { resumeCommand?: string; freshSessionCommand: string }>(stop: T) => ({ ...stop, resumeCommand: undefined, freshSessionCommand: "", terminalSpendingReason });
  return {
    ...snapshot,
    ...(needsYou ? { needsYou: strip(needsYou) as NonNullable<Snapshot["needsYou"]> } : {}),
    ...(snapshot.inProgress ? { inProgress: snapshot.inProgress.map(entry => entry.needsYou ? { ...entry, needsYou: strip(entry.needsYou) as NonNullable<Snapshot["needsYou"]> } : entry) } : {}),
    ...(requirements?.review ? { requirements: { ...requirements, review: strip(requirements.review) as NonNullable<typeof requirements.review> } } : {}),
  };
}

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
