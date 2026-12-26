// The status answer's `line` (Kiln Home Status and Navigation, technical design "Interfaces", the
// status `line` and "What working means"): what the home screen shows for a live run, in the run's
// own words. It changes only when the run's words, what comes next, its working state or its hold
// change: no relative times, so the home's fingerprint never rebuilds the list for the clock alone.

import type { Engine } from "../engine/engine.js";
import { processConfirmed } from "../engine/lane.js";
import { finishedRunWaits } from "../engine/run-state.js";
import { headerLine, nextWords, runSteps, runWords, wordsAreWorking, type NamedStep, type RunWordsKind } from "../engine/run-words.js";
import { headerLabel, type UnconfirmedView } from "../engine/parallel-view.js";
import type { Snapshot } from "../engine/snapshot.js";

export interface RunLine {
  working: boolean;
  /** The state in the header's own words, whatever it is (Kiln Follow Your Run UI AC-JOURNEY-04): "Paused in stage 3", "Interrupted". Absent from an older Kiln. */
  words?: { kind: RunWordsKind; label: string };
  /** Making accepted new phases ready has stopped and waits for Retry preparation. */
  preparation_stopped?: true;
  /** True from the moment an exit hold arrives: the run starts no new activity (technical design, "Exit after the current step"). */
  held: boolean;
  /** Nothing runs until the person resumes: a restart review, a Pause after it reached, a released Pause now hold, or Pause now after its process has ended (Kiln Run It Again AC-LIVE-01), whose "Pausing {activity}" stays in `words`. */
  paused: boolean;
  doing?: { text: string; since?: string };
  next?: string;
  limit?: { label: string; resets_at?: string };
  /** The step the run is on, or the one a usage wait interrupted, and the step that follows: skill and words (Kiln Home Next Step AC-NEXT-04). */
  current?: NamedStep;
  following?: NamedStep;
  /**
   * While phases run side by side, the header's words (Kiln Parallel Phases AC-PAGE-03): the pill,
   * what the state row names, when a stop it names was recorded, and the line's additions. The home
   * line says the same.
   */
  header?: { label: string; subject?: string; stopped_at?: string; additions: string[] };
  /** Kiln can't tell whether the run's one session, or any of them, still runs (Kiln Run It Again AC-LIVE-01): it isn't working, and it may be. */
  unconfirmed?: UnconfirmedView;
  /** A step goes on while the run itself waits for the person, so `working` is false and an exit still has it to end (Kiln Run It Again AC-HOLD-02). */
  going_on?: { text: string; since?: string };
}

/** The session the line's words are about: the run's own current one or, while Kiln can't check that one, the first of the phases beside it that is running. */
function sessionOnShow(engine: Engine, view: Snapshot) {
  const { current } = engine;
  const beside = current && engine.unconfirmed(current.phaseKey) ? view.inProgress?.find(phase => phase.headerState === "running") : undefined;
  return beside ? engine.forPhase(beside.key, () => engine.current)?.session : current?.session;
}

/** What `going_on` says of a step the run has no words for; an exit page says it without naming a step. */
export const UNNAMED_STEP = "Working";

/** The step that goes on while the run waits for the person: as its page would say it with nothing to wait for, or the first phase still at one. */
function goingOn(engine: Engine, view: Snapshot): NonNullable<RunLine["going_on"]> {
  const behind: Snapshot = { ...view, feature: { ...view.feature, state: view.feature.underlyingState ?? view.feature.state } };
  delete behind.heldInstruction; delete behind.storageFault;
  const words = runWords(behind);
  const phase = (["running", "pausing", "waiting"] as const).flatMap(kind => view.inProgress?.filter(one => one.headerState === kind && !one.launchHeldByBilling).slice(0, 1) ?? [])[0];
  const text = wordsAreWorking(words.kind) ? [words.label, headerLine(behind)?.subject].filter(Boolean).join(" · ")
    : phase ? headerLabel({ kind: phase.headerState!, phases: view.inProgress!.filter(one => one.headerState === phase.headerState).map(one => one.phaseId), inProgress: view.inProgress!.length }) : UNNAMED_STEP;
  const session = engine.current?.session ?? (phase && engine.forPhase(phase.key, () => engine.current)?.session);
  const since = session?.runs.at(-1)?.startedAt;
  return { text, ...(since ? { since } : {}) };
}

/**
 * A live run's line, from the snapshot the status projection built and the engine's own facts.
 *
 *   runLine(engine, view)  // { working: true, held: false, paused: false, doing: { text: "Running phase 3", since: "2026-12-03T14:02:11Z" }, next: "phase 4" }
 */
export function runLine(engine: Engine, view: Snapshot): RunLine {
  const words = runWords(view);
  const folderMissing = view.feature.state === "folder_missing";
  // Setting up after Start, and Kiln's own checks between sessions, are working too; a run stopped at an exit hold is not.
  // Once a Pause now session's process has ended, nothing is running for it: it leaves Working now and stops counting time while keeping its Pausing words (Kiln Run It Again AC-LIVE-01).
  // One held back by an instruction waits for the person, whatever step goes on behind it, as one stopped beside a working phase does (Kiln Run It Again AC-HOLD-03).
  const unchecked = engine.workingSessions || folderMissing ? undefined : engine.unconfirmedSessions[0]?.unconfirmed;
  const pausingNotRunning = words.kind === "pausing" && engine.workingSessions === 0 && !processConfirmed(engine.current);
  const pausingEnded = pausingNotRunning && !unchecked;
  const working = !folderMissing && !engine.heldForExit && !pausingNotRunning && (engine.settingUp || wordsAreWorking(words.kind));
  const header = folderMissing ? undefined : headerLine(view);
  // Phases interrupted by a restart wait for the one Resume Kiln, as the run's restart review is saved: paused (AC-PAGE-03).
  const line: RunLine = { working, held: engine.exitHoldBy !== undefined, paused: pausingEnded || words.kind === "paused" || words.kind === "interrupted" && (view.feature.state !== "complete" || finishedRunWaits(view)) };
  if (!folderMissing) line.words = words;
  if (view.feature.state === "complete" && view.continuation?.acceptance?.state === "blocked") line.preparation_stopped = true;
  if (header) line.header = { label: header.label, ...(header.subject ? { subject: header.subject } : {}), ...(header.stoppedAt ? { stopped_at: header.stoppedAt } : {}), additions: header.additions };
  // What comes next, working or paused: while paused, the row its Paused page names next (technical design, "What a line says").
  const next = words.kind === "setting_up" || engine.settingUp || folderMissing ? undefined : nextWords(view);
  if (next) line.next = next;
  const steps = words.kind === "setting_up" || engine.settingUp || folderMissing ? {} : runSteps(view);
  if (steps.following) line.following = steps.following;
  if (!working && unchecked) line.unconfirmed = { since: unchecked.since, reason: unchecked.reason };
  if (!working && !engine.heldForExit && (engine.phaseWorking || engine.workingBehindWait)) line.going_on = goingOn(engine, view);
  if (!working) return line;
  if (steps.current) line.current = steps.current;
  // Preparing a continuation's work: the page's words, since preparation began.
  const preparing = view.continuation?.acceptance?.state === "preparing";
  const since = view.waiting?.since ?? (preparing ? engine.preparingSince ?? view.continuation!.acceptance!.acceptedAt
    : engine.settingUp || words.kind === "setting_up" ? engine.record.startedAt
    : sessionOnShow(engine, view)?.runs.at(-1)?.startedAt);
  line.doing = { text: engine.settingUp && words.kind !== "setting_up" ? (view.feature.multiRepository ? "Setting up the worktrees…" : "Setting up the worktree…") : [words.label, ...header?.subject ? [header.subject] : [], ...header?.additions ?? []].join(" · "), ...(since ? { since } : {}) };
  if (view.waiting && words.kind === "waiting") line.limit = { label: view.waiting.limit.label, ...(view.waiting.limit.resetsAt ? { resets_at: view.waiting.limit.resetsAt } : {}) };
  return line;
}
