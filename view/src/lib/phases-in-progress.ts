// The run's page while phases run side by side (Kiln Parallel Phases AC-PAGE-01): which page
// shows the cards, and one phase's view of the snapshot, so a card or a phase page reads its own
// phase's `current`, `needsYou`, `waiting` and live controls with the screens built for one phase.

import { piecesInProgress } from "../../../src/engine/run-state.js";
import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";
import type { TerminalAnswer } from "../../../src/engine/terminal-answer.js";
import type { WorkCardView } from "../../../src/engine/work-cards.js";

export const BILLING_LAUNCH_HOLD = "This phase’s launch waits for the run’s billing approval.";
export const ACCOUNT_LAUNCH_HOLD = "This phase’s launch waits until Kiln can check your Claude Code account.";

/** Whether the run's page shows a card per piece of work: more than one phase holds a place, or one does beside a preflight, or while the whole run is stopped or couldn't be read again. */
export function showsCards(snapshot: Snapshot): boolean {
  const count = piecesInProgress(snapshot).length;
  return count > 1 || count > 0 && (!!snapshot.runStops?.length || !!snapshot.restartReviewCheckFailed);
}

const STATE_WORDS: Record<WorkCardView["state"], string> = { next: "Next", running: "Now", pausing: "Pausing", paused: "Paused", needs_you: "Needs you", waiting: "Waiting for usage", unconfirmed: "Checking session", interrupted: "Interrupted", done: "Finished" };
const MOVES: ReadonlySet<WorkCardView["state"]> = new Set(["next", "running", "pausing", "waiting"]);
/** The word before a card's place in the plan. A state that can move on by itself is only the last known one on a page that has lost Kiln. */
export const stateWord = (state: WorkCardView["state"], connected: boolean): string =>
  connected || !MOVES.has(state) ? STATE_WORDS[state] : `Last known: ${state === "running" ? "running" : STATE_WORDS[state].toLowerCase()}`;

const NEVER_PAUSED: ReadonlySet<WorkCardView["kind"]> = new Set(["preflight", "pull_request", "merge", "plan_push"]);
/** Whether this is work a person can pause at all; the preflight and the sessions of a delivery run to their end. */
export const canBePaused = (card: WorkCardView): boolean => !NEVER_PAUSED.has(card.kind);

/** Whether Pause is offered: something runs, and no pause is set or stopping it already. */
export const pauseOffered = (snapshot: Snapshot): boolean =>
  !!snapshot.pause.words && !snapshot.pause.pending && !snapshot.pause.run && !!snapshot.work?.some(card => card.state === "running" && canBePaused(card));

/** The phase in progress a phase page is about, or the preflight beside them, by its id or its key. */
export const phaseInProgress = (snapshot: Snapshot, id: string): PhaseInProgressView | undefined =>
  piecesInProgress(snapshot).find(piece => piece.phaseId === id || piece.key === id);

const RECONNECT = "Reconnect to see this command.";

/**
 * A snapshot with its terminal commands taken out, for a page that has lost Kiln: Kiln may still have
 * the conversation open, and a second session on it would collide with Kiln's own. What stopped, is
 * paused or waits for a review is given by `kiln status` too.
 *
 *   withoutCommands(snapshot).work?.[0]?.terminal
 *   // { kind: "withheld", line: "Reconnect to see this command. If Kiln is closed, `kiln status docs/changes/my-prd/` gives it." }
 */
export function withoutCommands(snapshot: Snapshot): Snapshot {
  const { work, runStops, sessionTerminals, requirements } = snapshot;
  const away = (answer: TerminalAnswer, saved: boolean): TerminalAnswer =>
    "command" in answer ? { kind: "withheld", line: saved ? `${RECONNECT} If Kiln is closed, \`kiln status ${snapshot.feature.prdFolder}\` gives it.` : RECONNECT } : answer;
  // The merge that waits is in what `kiln status` gives, under the pull request it waits for.
  const pullWaits = !!work?.some(card => card.merge?.stage === "waiting");
  return {
    ...snapshot,
    ...(work ? { work: work.map(card => card.terminal ? { ...card, terminal: away(card.terminal, card.state === "needs_you" || card.state === "paused") } : card) } : {}),
    ...(runStops ? { runStops: runStops.map(stop => ({ ...stop, terminal: away(stop.terminal, true) })) } : {}),
    ...(sessionTerminals ? { sessionTerminals: Object.fromEntries(Object.entries(sessionTerminals).map(([key, answer]) => [key, away(answer, pullWaits && (key === "pr" || key === "merge"))])) } : {}),
    ...(requirements?.review?.terminal ? { requirements: { ...requirements, review: { ...requirements.review, terminal: away(requirements.review.terminal, true) } } } : {}),
  };
}

/**
 * The snapshot as one phase in progress sees it: its own current session, stop or wait and live
 * controls and messages that weren't sent, in place of the shown phase's, and the feature state its own.
 *
 *   phaseSnapshot(snapshot, entry).needsYou?.phaseId  // entry.phaseId when it needs you
 */
export function phaseSnapshot(snapshot: Snapshot, entry: PhaseInProgressView): Snapshot {
  const state = entry.needsYou ? "needs_you" : entry.waiting ? "waiting" : "implementing";
  const { current: _current, needsYou: _needsYou, waiting: _waiting, liveControl: _live, unsentReplies: _unsent, ...rest } = snapshot;
  void _current; void _needsYou; void _waiting; void _live; void _unsent;
  return {
    ...rest,
    feature: { ...snapshot.feature, state, currentPhaseId: entry.phaseId },
    ...(entry.current ? { current: entry.current } : {}),
    ...(entry.needsYou ? { needsYou: entry.needsYou } : {}),
    ...(entry.waiting ? { waiting: entry.waiting } : {}),
    ...(entry.liveControl ? { liveControl: entry.liveControl } : {}),
    ...(entry.unsentReplies ? { unsentReplies: entry.unsentReplies } : {}),
  };
}
