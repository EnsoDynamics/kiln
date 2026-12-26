// What a run's page, its status answer, the home screen and the terminal say about phases in
// progress side by side (Kiln Parallel Phases AC-PAGE-03, AC-PAGE-04, AC-CLI-01): the header's
// state row and line, each plan row's line and the Runs alone tag. The engine fills the views; the
// words are made here once, so every surface says the same. Nothing here reads the clock.

import type { ParallelMaximum } from "../state/phases-run.js";

/** A phase in progress, as the header ranks it. `unconfirmed`: Kiln can't tell whether its session still runs (Kiln Run It Again AC-LIVE-01). */
export type HeaderPhaseState = "needs_you" | "interrupted" | "running" | "pausing" | "paused" | "waiting" | "unconfirmed";

/** Why Kiln can't tell whether an activity's session still runs, and since when. */
export interface UnconfirmedView { since: string; reason: string }
/** The pill of an activity, a phase or a run whose session Kiln can't check. */
export const CHECKING_SESSION = "Checking session";
/** What a card says while its session can't be checked, above why. */
export const CHECKING_WHETHER_RUNNING = "Checking whether the session is still running…";
/** Why nothing takes the session's place meanwhile, below that. */
export const NOT_REPLACED_WHILE_CHECKING = "Kiln starts nothing in its place while it rechecks every 5 seconds. Exit now is still available.";

/** The order the header picks its state in (AC-PAGE-03): the first that any phase in progress is in. */
export const HEADER_ORDER: readonly HeaderPhaseState[] = ["needs_you", "interrupted", "running", "pausing", "paused", "waiting", "unconfirmed"];
/** The order while an unfinished preflight comes first: nothing interrupted waits for the person then, since Kiln goes on with it by itself once the preflight is done (Kiln Follow Your Run UI AC-JOURNEY-04). */
export const BEHIND_PREFLIGHT: readonly HeaderPhaseState[] = ["needs_you", "running", "pausing", "paused", "waiting", "interrupted", "unconfirmed"];

/** Why a phase that runs alone does (AC-PAGE-04). */
export type RunsAloneView =
  | { reason: "early_merge"; branch: string }
  | { reason: "merge_in"; phases: string[] }
  | { reason: "attended" }
  | { reason: "one_at_a_time" };

/** What keeps the whole run from starting a phase, as a row and the status name it. */
export type RunHoldView = "pause" | "pause_after" | "run_stop" | "billing" | "account" | "exit" | "restart" | "recovery";

export type StoppedDependencyState = "needs_you" | "paused" | "waiting" | "interrupted";
const STOPPED_DEPENDENCY_WORDS: Record<StoppedDependencyState, string> = {
  needs_you: "needs you", paused: "is paused", waiting: "is waiting for usage", interrupted: "is interrupted",
};

export function isStoppedDependency(state: HeaderPhaseState | undefined): state is StoppedDependencyState {
  return state !== undefined && Object.hasOwn(STOPPED_DEPENDENCY_WORDS, state);
}

/** What a phase that hasn't started waits for, the schedule's one reason (AC-PAGE-04). */
export type PlanWaitView =
  | { reason: "after"; phases: string[]; /** A named phase that is stopped, and how. */ stopped?: { phase: string; state: StoppedDependencyState }; /** A part of a split phase it waits for, and the phase it is part of. */ part?: { phase: string; of: string } }
  | { reason: "run_held"; hold: RunHoldView }
  /** A preflight that stopped, is paused or interrupted, or waits for usage: nothing starts until it is done. */
  | { reason: "after_preflight"; state: StoppedDependencyState }
  | { reason: "account_at_limit"; agent: string }
  | { reason: "waits_to_run_alone"; phases: string[] }
  | { reason: "behind_runs_alone"; phase: string }
  | { reason: "no_place" };

/** The line's addition (AC-PAGE-03's table): the first row that applies. */
export type HeaderAddition =
  | { kind: "run_stopped" }
  | { kind: "wait_for_stopped"; phases: string[]; stopped: string }
  | { kind: "runs_alone"; phase: string }
  | { kind: "starts_when_one_finishes"; phase: string }
  | { kind: "nothing_else" };

/**
 * The header while phases run side by side (Kiln Parallel Phases, "Snapshot", `header`): present
 * while In parallel is chosen and a phase holds a place, while more than one does, or while the
 * whole run is stopped with a phase holding a place.
 */
export interface HeaderView {
  /**
   * The state row, while more than one phase holds a place, a preflight stands beside one, or the whole
   * run is stopped, or while nothing runs for the one phase in progress because its next launch is held
   * back or no Kiln is running (Kiln Run It Again AC-LIVE-01); otherwise today's.
   */
  state?: {
    kind: HeaderPhaseState;
    /** The phases in that state, in plan order. */
    phases: string[];
    /** The unfinished preflight beside the phases is in that state too. */
    preflight?: true;
    /** How many phases hold a place. */
    inProgress: number;
    /** The stop of the whole run the state row names, ahead of any phase's. */
    runStop?: { title: string; stoppedAt: string };
    /** When the first phase named stopped, for a Needs you row. */
    stoppedAt?: string;
    /** The title of the one phase named, where one is. */
    title?: string;
  };
  /** The number chosen, with In parallel. */
  maximum?: ParallelMaximum;
  addition?: HeaderAddition;
}

/** "3", "3 and 4", "3, 4 and 5". */
export const listed = (items: readonly string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
/** "phase 3", "phases 3 and 4". */
export const phasesWord = (ids: readonly string[]) => `${ids.length === 1 ? "phase" : "phases"} ${listed(ids)}`;
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/** What the state row names, the preflight first: "preflight and phases 3 and 4". */
export const headerNames = (state: NonNullable<HeaderView["state"]>) => listed([...(state.preflight ? ["preflight"] : []), ...(state.phases.length ? [phasesWord(state.phases)] : [])]);

/**
 * The state row's words (AC-PAGE-03; Kiln Follow Your Run UI AC-JOURNEY-04): Needs you and
 * Interrupted alone, and the phases running, pausing or paused named.
 *
 *   headerLabel({ kind: "running", phases: ["3", "4"], inProgress: 2 })  // "Running phases 3 and 4"
 *   headerLabel({ kind: "paused", phases: ["3", "4"], inProgress: 2 })   // "Paused in phases 3 and 4"
 */
export function headerLabel(state: NonNullable<HeaderView["state"]>): string {
  switch (state.kind) {
    case "needs_you": return "Needs you";
    case "interrupted": return "Interrupted";
    case "running": return `Running ${headerNames(state)}`;
    case "pausing": return `Pausing ${headerNames(state)}`;
    case "paused": return `Paused in ${headerNames(state)}`;
    case "waiting": return "Waiting for usage";
    case "unconfirmed": return CHECKING_SESSION;
  }
}

/**
 * What the state row names beside the pill, before the line's additions: the stop of the whole run,
 * or the phases in that state and a preflight beside them, with the one phase's title. When it stopped is the caller's, since
 * it reads the clock.
 *
 *   headerSubject({ kind: "needs_you", phases: ["3"], title: "Return labels", inProgress: 2 })  // "Phase 3 · Return labels"
 */
export function headerSubject(state: NonNullable<HeaderView["state"]>): string | undefined {
  if (state.runStop) return state.runStop.title;
  if (state.kind === "running" || state.kind === "pausing" || state.kind === "paused") return undefined;
  return capital(`${headerNames(state)}${state.title ? ` · ${state.title}` : ""}`) || undefined;
}

/**
 * The line's additions with In parallel chosen (AC-PAGE-03): the maximum, then the first row of its
 * table that applies.
 *
 *   headerAdditions({ maximum: 2, addition: { kind: "starts_when_one_finishes", phase: "6" } })  // ["up to 2 at once", "phase 6 starts when one finishes"]
 */
export function headerAdditions(header: HeaderView | undefined): string[] {
  if (!header || header.maximum === undefined) return [];
  return [`up to ${header.maximum} at once`, ...(header.addition ? [additionText(header.addition)] : [])];
}

function additionText(addition: HeaderAddition): string {
  switch (addition.kind) {
    case "run_stopped": return "nothing new starts until it is resolved";
    case "wait_for_stopped": return `${phasesWord(addition.phases)} ${addition.phases.length === 1 ? "waits" : "wait"} for phase ${addition.stopped}`;
    case "runs_alone": return `phase ${addition.phase} runs alone`;
    case "starts_when_one_finishes": return `phase ${addition.phase} starts when one finishes`;
    case "nothing_else": return "nothing else can start yet";
  }
}

const HOLD_WORDS: Record<RunHoldView, string> = {
  pause: "Waits for the run's pause to end",
  pause_after: "Waits: the run pauses after the phases in progress",
  run_stop: "Waits for the run's stop to be resolved",
  billing: "Waits for the billing decision",
  account: "Waits until Kiln can check the account",
  exit: "Waits: Kiln is exiting after the current step",
  restart: "Waits for Resume Kiln",
  recovery: "Waits until Kiln has picked up the phases in progress",
};

/**
 * A plan row's line for a phase that hasn't started (AC-PAGE-04's table).
 *
 *   planWaitLine({ reason: "after", phases: ["3"], stopped: { phase: "3", state: "needs_you" } })  // "After phase 3, which needs you"
 *   planWaitLine({ reason: "no_place" })  // "Starts when a phase in progress finishes"
 */
export function planWaitLine(wait: PlanWaitView): string {
  switch (wait.reason) {
    case "after": {
      const state = wait.stopped && STOPPED_DEPENDENCY_WORDS[wait.stopped.state];
      const why = !wait.stopped ? "" : wait.phases.length > 1 ? `; phase ${wait.stopped.phase} ${state}` : `, which ${state}`;
      const part = wait.part ? `, part of phase ${wait.part.of}` : "";
      return `After ${phasesWord(wait.phases)}${part}${why}`;
    }
    case "run_held": return HOLD_WORDS[wait.hold];
    case "after_preflight": return `After the preflight, which ${STOPPED_DEPENDENCY_WORDS[wait.state]}`;
    case "account_at_limit": return `Waits for ${wait.agent} usage`;
    case "waits_to_run_alone": return `Runs alone: waits for ${phasesWord(wait.phases)} to finish`;
    case "behind_runs_alone": return `After phase ${wait.phase}, which runs alone`;
    case "no_place": return "Starts when a phase in progress finishes";
  }
}

/**
 * The Runs alone tag's why (AC-PAGE-04).
 *
 *   runsAloneWhy({ reason: "merge_in", phases: ["8"] })  // "merges in phase 8"
 */
export function runsAloneWhy(alone: RunsAloneView): string {
  switch (alone.reason) {
    case "early_merge": return `merges early to ${alone.branch}`;
    case "merge_in": return `merges in ${phasesWord(alone.phases)}`;
    case "attended": return "planned as needing you there";
    case "one_at_a_time": return "started one at a time";
  }
}

/**
 * The header in one line of words, for the terminal and the home screen: the state row's pill and
 * what it names, then the line's additions. `today` stands in for the pill while the state row is
 * today's, as with one phase in progress. `stopped` is when a stop the state row names was recorded,
 * as the caller's clock says it.
 *
 *   headerText({ state: { kind: "running", phases: ["3", "4"], inProgress: 2 }, maximum: 2, addition: { kind: "nothing_else" } }, "")
 *   // "running phases 3 and 4 · up to 2 at once · nothing else can start yet"
 */
export function headerText(header: HeaderView, today: string, stopped?: string): string {
  const state = header.state;
  const lead = state ? [headerLabel(state), ...state.runStop || state.kind === "needs_you" || state.kind === "interrupted" || state.kind === "waiting" ? [headerSubject(state) ?? ""] : [], stopped ? `stopped ${stopped}` : ""].filter(Boolean).join(" · ") : today;
  const text = [lead, ...headerAdditions(header)].filter(Boolean).join(" · ");
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * A home Needs you line while phases run side by side (AC-PAGE-03): a stop of the whole run named
 * as its heading says it, stopped phases with "stopped", then In parallel's additions. Without a
 * subject, today's line for the one stop, then the additions.
 *
 *   homeNeedsLine("Build stopped in phase 3.", { subject: "Billing needs a decision", additions: ["up to 2 at once"] })  // "Billing needs a decision · up to 2 at once."
 *   homeNeedsLine("Build stopped in phase 3.", { subject: "Phases 3 and 4", additions: [] })                            // "Phases 3 and 4 stopped."
 *   homeNeedsLine("Build stopped in phase 3.", { additions: ["up to 2 at once"] })                                    // "Build stopped in phase 3. Up to 2 at once."
 */
export function homeNeedsLine(today: string, header: { subject?: string; additions: readonly string[] } | undefined): string {
  if (!header) return today;
  if (header.subject !== undefined) return `${[/^(Phases? |Preflight\b)/.test(header.subject) ? `${header.subject} stopped` : header.subject, ...header.additions].join(" · ")}.`;
  return header.additions.length ? `${today} ${capital(header.additions.join(" · "))}.` : today;
}

/**
 * A phase at Merge back bringing in work merged back while it ran (AC-PAGE-02).
 *
 *   bringingInHeading(["4"])  // "Bringing in phase 4"
 *   bringingInLine(["4"])     // "Phase 4 merged back first. This session is combining both phases' work and re-running the tests before it merges back."
 */
export const bringingInHeading = (phases: readonly string[]) => `Bringing in ${phasesWord(phases)}`;
export function bringingInLine(phases: readonly string[]): string {
  return `${capital(phasesWord(phases))} merged back first. This session is combining ${phases.length === 1 ? "both phases’ work" : "their work with its own"} and re-running the tests before it merges back.`;
}

/**
 * Whether a phase is at Merge back (AC-PAGE-02): the step is current, or, where steps are only
 * observed (Codex, or a session resumed with a note), seen.
 *
 *   atMergeBack([{ name: "Merge back", state: "observed" }])  // true
 */
export function atMergeBack(steps: readonly { name: string; state: string }[]): boolean {
  return steps.some(step => step.name === "Merge back" && (step.state === "current" || step.state === "observed"));
}
