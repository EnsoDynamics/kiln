// What a connected run says it is doing, in the words of its header's pill, and what comes next
// (Kiln Home Status and Navigation AC-GROUP-03, AC-TRACK-03; technical design, "What a working line
// says" and "What comes next on a live run"). Kept out of the view so the run header and the status
// answer's `line` read one copy: the header calls `runWords` for a connected run, and the home
// screen reads the same words from `kiln status`. Nothing here reads the clock.

import { activityKeyKind } from "../state/activity-keys.js";
import { positionText } from "../audit/audit-names.js";
import type { PhaseView, RequirementsRow, Snapshot } from "./snapshot.js";
import { BUILD_SKILL, DELIVERY_AUDIT, TEST_AUDIT } from "../home/next-step.js";
import { finishedRunWaits, journalHoldsRun, mergeHeldByExit, mergesByItself, planNumber, pullRequestsWait, settingUp, stageRow, unconfirmedPull } from "./run-state.js";
import { CHECKING_SESSION, headerAdditions, headerLabel, headerSubject, phasesWord, type HeaderPhaseState } from "./parallel-view.js";
import { phasesAdded } from "./new-phases-wording.js";

export const PR_ID = "pr";
/** The pull request row's title, when development delivery is off. */
export const PR_TITLE = "Final pull request";
/** The pull request row's title when development delivery is on, and the rows after delivery. */
export const DELIVERY_TITLE = "Finalize delivery";
export const MERGE_TITLE = "Merge";
export const PLAN_PUSH_TITLE = "Push the plan";

/** An audit's, the preflight's, the merge's or the run's key: named by its title, never "phase <id>" (one shared key classifier). */
export function namedActivity(id: string): boolean {
  const kind = activityKeyKind(id);
  return kind === "audit" || kind === "preflight" || kind === "merge" || kind === "plan_push" || kind === "run";
}

/** "phase 2b", "the pull request" (AC-PR-05), an audit's title or "preflight". */
export function phaseName(id: string, snapshot?: Snapshot): string {
  if (activityKeyKind(id) === "requirements") return [...(snapshot?.requirements?.rows ?? []), ...(snapshot?.plan?.requirementRows ?? []), ...(snapshot?.endedStages ?? [])].find(row => id === `req-${row.activityId}`)?.title ?? "requirements stage";
  if (activityKeyKind(id) === "run") return "the run";
  return namedActivity(id) ? ((snapshot?.activities?.find(r => r.id === id)?.title ?? (activityKeyKind(id) === "preflight" ? "Preflight" : "This audit")).toLowerCase()) : id === PR_ID ? "the pull request" : `phase ${id}`;
}

export type RunWordsKind = "implementing" | "pausing" | "paused" | "needs_you" | "waiting" | "complete" | "review" | "interrupted" | "setting_up" | "not_started" | "unconfirmed";

/** Requirements work as the header says it: a stage by its number in the plan, else its title, and work at a review by what it is for. */
function stageWords(snapshot: Snapshot, row: RequirementsRow): string {
  if (row.task === "feedback" || row.refreshing === "feedback") return "Working your feedback in";
  if (row.refreshing === "recheck") return "Refreshing the review";
  const number = planNumber(snapshot, row);
  return `Running ${number ? `stage ${number}` : row.title}`;
}

/**
 * The header's words and kind for a connected run (Kiln Follow Your Run UI AC-JOURNEY-04): work under
 * way by name, and Needs you for whatever waits for the person. A run setting up after Start says what
 * its Start note says, since its page is still the start page then.
 *
 *   runWords(running).label  // "Running phase 3"
 */
export function runWords(snapshot: Snapshot): { kind: RunWordsKind; label: string } {
  const words = stateWords(snapshot);
  // A run its home screen's exit holds between steps starts nothing next (Kiln Home Status and Navigation, "Its header").
  return snapshot.exit?.heldForHome && words.kind === "implementing" && (snapshot.feature.state !== "complete" || mergeHeldByExit(snapshot)) ? { kind: words.kind, label: "Home screen exiting" } : words;
}

function stateWords(snapshot: Snapshot): { kind: RunWordsKind; label: string } {
  const { feature } = snapshot;
  // An instruction Kiln can't tell the result of holds the run back, whatever its phases do (Kiln Run It Again AC-HOLD-03).
  if (journalHoldsRun(snapshot) && feature.state !== "folder_missing") return NEEDS_YOU;
  // Preparing an accepted continuation: its page's words (Kiln After Delivery, "Display Contract"). In the restart review it waits for Resume Kiln.
  const acceptance = snapshot.continuation?.acceptance?.state;
  if (acceptance === "preparing" && !snapshot.restartReview) return { kind: "setting_up", label: "Preparing additional work" };
  if (feature.state === "not_started" && settingUp(snapshot)) return { kind: "setting_up", label: feature.multiRepository ? "Setting up the worktrees…" : "Setting up the worktree…" };
  // Open with Start not yet pressed carries out nothing.
  if (feature.state === "not_started") return { kind: "not_started", label: "Not started" };
  const current = feature.currentPhaseId ?? snapshot.current?.phaseId;
  // While phases run side by side, or a preflight stands beside one, the header's state row governs (Kiln Parallel Phases AC-PAGE-03).
  const several = snapshot.parallelHeader?.state;
  if (several && feature.state !== "complete" && feature.state !== "folder_missing") return { kind: HEADER_KINDS[several.kind], label: headerLabel(several) };
  // Pause now reads Pausing, then Paused, never Needs you (Kiln Pause Now, "The Pause Now State").
  const pauseNow = snapshot.liveControl?.pauseNow;
  if (pauseNow && (feature.state === "implementing" || feature.state === "needs_you")) {
    const row = stageRow(snapshot, pauseNow.activityKey);
    const number = row && planNumber(snapshot, row);
    // Feedback and a review made again have no name of their own, so the state stands alone.
    const name = row && (row.task === "feedback" || row.refreshing) ? undefined : number ? `stage ${number}` : phaseName(pauseNow.activityKey, snapshot);
    if (pauseNow.phase === "paused" && pauseNow.releasedAt) return { kind: "paused", label: name ? `Paused in ${name}` : "Paused" };
    return snapshot.current?.unconfirmed ? CHECKING : { kind: "pausing", label: name ? `Pausing ${name}` : "Pausing" };
  }
  // Its one session can't be checked: the run doesn't say it works, or on what (Kiln Run It Again AC-LIVE-01).
  if (feature.state === "implementing" && snapshot.current?.unconfirmed) return CHECKING;
  const requirements = snapshot.requirements;
  if (requirements && ["implementing", "early_review", "final_review"].includes(feature.state)) {
    if (feature.state !== "implementing") return { kind: "review", label: "Needs you" };
    const running = requirements.rows.filter(row => row.key !== "build").find(row => row.state === "running");
    if (running) return { kind: "implementing", label: stageWords(snapshot, running) };
    return { kind: "implementing", label: requirements.afterFinalFeedback ? "Working your feedback in" : "Starting the next requirements stage" };
  }
  switch (feature.state) {
    case "needs_you": return NEEDS_YOU;
    case "waiting": return { kind: "waiting", label: "Waiting for usage" };
    // Kiln was reopened and waits for Resume Kiln: the work is interrupted, not paused by the person.
    case "paused": return snapshot.restartReview ? { kind: "interrupted", label: "Interrupted" } : { kind: "paused", label: "Paused" };
    case "folder_missing": return { kind: "needs_you", label: "Folder missing" };
    case "complete": return completeWords(snapshot);
    default:
      if (snapshot.auditLoops?.position) return { kind: "implementing", label: positionText(snapshot.auditLoops.position) };
      if (current === undefined) return { kind: "implementing", label: startingWords(snapshot) };
      return { kind: "implementing", label: activityKeyKind(current) === "final_delivery" ? "Opening the pull request" : `Running ${phaseName(current, snapshot)}` };
  }
}

/** Between two pieces of work: the row that comes next, as in "Starting phase 4". */
function startingWords(snapshot: Snapshot): string {
  const rows = snapshot.activities ?? snapshot.phases;
  const next = rows.find(row => row.state !== "done" && row.state !== "split" && !row.skippedByLimit);
  if (!next) return "Starting the next step";
  if (next.kind === "final_delivery") return "Starting the pull request";
  return `Starting ${next.kind === "delivery_audit" || next.kind === "test_audit" ? `the ${next.title.toLowerCase()}` : phaseName(next.id, snapshot)}`;
}

/** A finished run: what it still does or waits for, then how its work was delivered. */
function completeWords(snapshot: Snapshot): { kind: RunWordsKind; label: string } {
  if (finishedRunWaits(snapshot)) return { kind: "interrupted", label: "Interrupted" };
  const after = snapshot.afterDelivery;
  const push = after?.planPush && after.planPush.state !== "done" ? after.planPush.state : undefined;
  const merge = after?.merge && after.merge.state !== "done" ? after.merge.state : undefined;
  if (push === "accepting") return { kind: "implementing", label: "Checking for new phases" };
  if (push || merge) {
    const state = push ?? merge;
    if (state === "stopped") return NEEDS_YOU;
    if (state === "interrupted") return { kind: "interrupted", label: "Interrupted" };
    if (state === "waiting") return { kind: "waiting", label: "Waiting for usage" };
    if (state === "unconfirmed") return CHECKING;
    return { kind: "implementing", label: push ? "Pushing the plan" : "Merging" };
  }
  if (snapshot.continuation?.acceptance?.state === "blocked") return NEEDS_YOU;
  // A pull request that waits, or was closed without merging, comes before what a check for new phases found (Kiln Follow Your Run UI AC-MERGE-01).
  if (pullRequestsWait(snapshot)) return mergesByItself(snapshot) ? { kind: "implementing", label: "Merging" } : NEEDS_YOU;
  const found = planCheckWords(snapshot);
  if (found) return { kind: "complete", label: found };
  if (snapshot.pullRequests?.length) return { kind: "complete", label: "Merged" };
  if (unconfirmedPull(snapshot)) return { kind: "complete", label: "Finished" };
  return { kind: "complete", label: snapshot.developmentDelivery?.authorization.enabled ? "Development delivered" : "Already merged" };
}

/** What the look for new phases says of a finished run (Kiln Continue Added Phases AC-OFFER-01, Kiln After Delivery AC-WAIT-03): nothing while its delivery waits to merge, and only phases found while a pull request is closed. */
function planCheckWords(snapshot: Snapshot): string | undefined {
  const check = snapshot.continuation?.check;
  if (!check || snapshot.afterDelivery?.waiting || check.status === "awaiting_merge") return undefined;
  const closed = snapshot.afterDelivery?.pullRequests.some(pull => pull.state === "closed");
  if (check.status === "checking" || check.status === "failed") return closed ? undefined : check.status === "checking" ? "Checking for new phases" : "Could not check for new phases";
  return phasesAdded(check.result) ? "New phases found" : undefined;
}

const NEEDS_YOU = { kind: "needs_you", label: "Needs you" } as const;
const CHECKING = { kind: "unconfirmed", label: CHECKING_SESSION } as const;
const HEADER_KINDS: Record<HeaderPhaseState, RunWordsKind> = { needs_you: "needs_you", interrupted: "interrupted", running: "implementing", pausing: "pausing", paused: "paused", waiting: "waiting", unconfirmed: "unconfirmed" };

/**
 * The header's words beyond the pill while phases run side by side (Kiln Parallel Phases
 * AC-PAGE-03): what the state row names, a stop of the whole run or the phases in its state, and
 * the line's additions with In parallel chosen. The run's page, the home line and the terminal
 * read these one copy.
 *
 *   headerLine(snapshot)  // { label: "Running phases 3 and 4", additions: ["up to 2 at once", "phase 6 starts when one finishes"] }
 */
export function headerLine(snapshot: Snapshot): { label: string; subject?: string; stoppedAt?: string; additions: string[] } | undefined {
  const header = snapshot.parallelHeader;
  if (!header) return undefined;
  // Held back by an instruction, the whole run needs the person: no phase is named for it, and what is under way stays in the additions.
  const state = journalHoldsRun(snapshot) ? undefined : header.state;
  const subject = state ? headerSubject(state) : undefined;
  const stoppedAt = state?.runStop?.stoppedAt ?? state?.stoppedAt;
  return { label: state ? headerLabel(state) : runWords(snapshot).label, ...(subject ? { subject } : {}), ...(stoppedAt ? { stoppedAt } : {}), additions: headerAdditions(header) };
}

/** Whether these words are a run carrying out a step (technical design, "What working means"). */
export const wordsAreWorking = (kind: RunWordsKind) => kind === "implementing" || kind === "pausing" || kind === "waiting" || kind === "setting_up";

/** Whether the run couldn't be read again and nothing of it is running: what comes next was read before, so it isn't said. */
const unread = ({ feature, restartReviewCheckFailed }: Snapshot) => !!restartReviewCheckFailed && (feature.underlyingState ?? feature.state) === "paused";

/**
 * The run's name for what comes after the activity it is on (technical design, "What comes next
 * on a live run"): the review Kiln stops at when the running stage makes it due, else the first row
 * its page lists after the current one that isn't done. Undefined when the page lists nothing
 * between here and the build, or nothing after the current row.
 *
 *   nextWords(building)  // "phase 4"
 */
export function nextWords(snapshot: Snapshot): string | undefined {
  if (unread(snapshot)) return undefined;
  const { feature } = snapshot;
  const requirements = snapshot.requirements;
  if (requirements?.afterFinalFeedback) return requirements.afterFinalFeedback === "build" ? "build" : "final stakeholder review";
  if (requirements && requirements.rows.some(row => row.key !== "build" && row.state !== "done")) {
    const rows = requirements.rows;
    const at = rows.findIndex(row => row.key !== "build" && row.state !== "done");
    const here = rows[at]!;
    const lower = (row: RequirementsRow) => row.key === "build" || row.key === "kiln:next" ? undefined : row.title.charAt(0).toLowerCase() + row.title.slice(1);
    // No stage running (paused between stages, held, or not yet started): the first row not done is the stage that runs next.
    if (here.state === "next" || here.state === "planned") return lower(here);
    const waits = snapshot.settings.waitAtEarlyReview?.value !== false;
    if (here.stop && (here.stop === "final" || waits)) return here.stop === "final" ? "final stakeholder review" : "early stakeholder review";
    const next: RequirementsRow | undefined = rows.slice(at + 1).find(row => row.state !== "done");
    return next ? lower(next) : undefined;
  }
  const rows: PhaseView[] = snapshot.activities ?? snapshot.phases;
  const several = severalSteps(snapshot, rows);
  if (several) return several.following ? several.following.title.charAt(0).toLowerCase() + several.following.title.slice(1) : undefined;
  const current = snapshot.liveControl?.pauseNow?.activityKey ?? feature.currentPhaseId ?? snapshot.current?.phaseId ?? snapshot.waiting?.phaseId;
  const at = current ? rows.findIndex(row => row.id === current) : -1;
  // While paused between activities, the row the Paused page names next: the first not yet done.
  // Before Start the plan lists the audits' rows too (Kiln Accounts and Usage AC-MODELS-03); they are never what a run not yet started does next.
  const beforeStart = (feature.underlyingState ?? feature.state) === "not_started";
  const next = rows.slice(at + 1).find(row => row.state !== "done" && row.state !== "split" && row.id !== current && !(beforeStart && row.plannedActivity));
  return next ? phaseName(next.id, snapshot) : undefined;
}

/** An activity a home line names: its skill where it runs one, and its words as the run's page says them. */
export interface NamedStep { title: string; skill?: string }

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/** A row's skill: a requirements stage's own, the build's, an audit's, or none for Kiln's own steps. */
function activitySkill(row: PhaseView | undefined): string | undefined {
  switch (row?.kind) {
    case undefined: case "implementation": return row ? BUILD_SKILL : undefined;
    case "delivery_audit": return DELIVERY_AUDIT.skill;
    case "test_audit": return TEST_AUDIT.skill;
    case "preflight": return "build-preflight";
    default: return undefined;
  }
}
const requirementsStep = (row: RequirementsRow): NamedStep => row.key === "build" ? { title: "Build", skill: BUILD_SKILL } : { title: row.title, ...(row.skill && !row.addedByKiln && !row.noSession ? { skill: row.skill } : {}) };

/**
 * The step a working run is on and the step that follows it, structured for the home line (Kiln Home Next Step AC-NEXT-04;
 * technical design, "Working and waiting"): from the same snapshot and row order the run page uses. While the run waits for a
 * usage limit, the step is the one the wait interrupted. A Kiln-only step, such as a stakeholder review at a stop, has no skill.
 *
 *   runSteps(building)  // { current: { title: "Phase 3", skill: "implement-from-requirements" }, following: { title: "Phase 4", skill: "implement-from-requirements" } }
 */
export function runSteps(snapshot: Snapshot): { current?: NamedStep; following?: NamedStep } {
  if (unread(snapshot)) return {};
  const requirements = snapshot.requirements;
  if (requirements?.afterFinalFeedback) {
    return {
      current: { title: "Working your feedback in" },
      following: requirements.afterFinalFeedback === "build" ? { title: "Build", skill: BUILD_SKILL } : { title: "Final stakeholder review" },
    };
  }
  if (requirements && requirements.rows.some(row => row.key !== "build" && row.state !== "done")) {
    const rows = requirements.rows;
    const at = rows.findIndex(row => row.key !== "build" && row.state !== "done");
    const here = rows[at]!;
    const active = here.state === "running" || here.state === "waiting" || here.state === "needs_you";
    const after = rows.slice(at + (active ? 1 : 0)).find(row => row.state !== "done");
    const waits = snapshot.settings.waitAtEarlyReview?.value !== false;
    // A review Kiln stops at is its own step, never a stage of the method's.
    const stop = active && here.stop && (here.stop === "final" || waits) ? { title: here.stop === "final" ? "Final stakeholder review" : "Early stakeholder review" } : undefined;
    // Without the plan, a placeholder stands for stages Kiln can't name: what follows it is uncertain, and left out (AC-NEXT-07). So is
    // the build after a working stage when no plan is shown: the page lists no stage after it, though the method may run more first.
    const planShown = requirements.plan.readAt !== undefined;
    const certain = here.key !== "kiln:next" && after?.key !== "kiln:next" && !(active && after?.key === "build" && !planShown);
    return { ...(active ? { current: requirementsStep(here) } : {}), ...(stop ? { following: stop } : after && certain ? { following: requirementsStep(after) } : {}) };
  }
  const rows: PhaseView[] = snapshot.activities ?? snapshot.phases;
  const several = severalSteps(snapshot, rows);
  if (several) return several;
  const words = runWords(snapshot);
  // Kiln's own merge after delivery is the step the run is on, in the words of its page (AC-PATH-08).
  if (snapshot.feature.state === "complete" && words.kind === "implementing" && words.label === "Merging") return { current: { title: words.label } };
  const pauseNow = snapshot.liveControl?.pauseNow;
  const current = pauseNow?.activityKey ?? snapshot.feature.currentPhaseId ?? snapshot.current?.phaseId ?? snapshot.waiting?.phaseId;
  const at = current ? rows.findIndex(row => row.id === current) : -1;
  const beforeStart = (snapshot.feature.underlyingState ?? snapshot.feature.state) === "not_started";
  const named = (row: PhaseView): NamedStep => { const skill = activitySkill(row); return { title: capital(phaseName(row.id, snapshot)), ...(skill ? { skill } : {}) }; };
  const row = at >= 0 ? rows[at] : undefined;
  // Stopped by Pause now, the run takes the interrupted step up again: that step is what follows, not the row after it.
  if (words.kind === "paused" && pauseNow && row && row.state !== "done") return { following: named(row) };
  // An audit turned off is never what follows (AC-PATH-05): the run goes past it.
  const next = rows.slice(at + 1).find(row => row.state !== "done" && row.state !== "split" && row.id !== current && !(beforeStart && row.plannedActivity) && !row.skippedByLimit);
  // The page's own words for the step it is on: an audit's loop as its page counts it, or the activity it names.
  const own = words.kind !== "implementing" ? undefined : snapshot.auditLoops?.position ? words.label : /^Running /.test(words.label) ? capital(words.label.replace(/^Running /, "")) : undefined;
  return {
    ...(row ? { current: { ...named(row), ...(own && !snapshot.waiting ? { title: own } : {}) } } : {}),
    ...(next ? { following: named(next) } : {}),
  };
}

/**
 * While more than one phase holds a place (Kiln Parallel Phases AC-PAGE-03, PAGE-001): the step is
 * every phase being implemented, as "Phases 3 and 4", and what follows is the schedule's Next, the row the
 * phase plan marks, else the earliest phase that hasn't started, else the delivery audit.
 *
 *   severalSteps(snapshot, rows)  // { current: { title: "Phases 3 and 4", skill: "implement-from-requirements" }, following: { title: "Phase 6", skill: "implement-from-requirements" } }
 */
function severalSteps(snapshot: Snapshot, rows: readonly PhaseView[]): { current?: NamedStep; following?: NamedStep } | undefined {
  const inProgress = snapshot.inProgress;
  if (!inProgress || inProgress.length < 2) return undefined;
  const ids = inProgress.map(phase => phase.phaseId);
  // Running now names only the phases being implemented, not one at Needs you, paused, pausing or waiting.
  const running = inProgress.filter(phase => phase.headerState === "running" && !phase.launchHeldByBilling).map(phase => phase.phaseId);
  const phase = (row: PhaseView | undefined) => row && (row.kind ?? "implementation") === "implementation" && !row.plannedActivity && !ids.includes(row.id) && row.state !== "done" && row.state !== "split";
  const next = rows.find(row => phase(row) && row.state === "next" && row.waits?.reason === "no_place") ?? rows.find(phase);
  const audit = next ? undefined : rows.find(row => row.kind === "delivery_audit" && row.state !== "done" && !row.skippedByLimit);
  const following = next ? { title: capital(phaseName(next.id, snapshot)), skill: BUILD_SKILL } : audit ? { title: audit.title, skill: DELIVERY_AUDIT.skill } : undefined;
  return { ...(running.length ? { current: { title: capital(phasesWord(running)), skill: BUILD_SKILL } } : {}), ...(following ? { following } : {}) };
}
