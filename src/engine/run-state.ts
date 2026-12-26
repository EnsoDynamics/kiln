// Where a run stands, worked out once for the bar's marker, the run's header, the home screen and
// `kiln status` (Kiln Follow Your Run UI AC-JOURNEY-03, AC-JOURNEY-04; technical design, "The Bar"
// and "The Header Line"). It reads the published snapshot alone: no clock, no files.

import { activityKeyKind } from "../state/activity-keys.js";
import { BEHIND_PREFLIGHT, HEADER_ORDER, listed, phasesWord, type HeaderPhaseState } from "./parallel-view.js";
import type { AfterDeliveryView, PhaseInProgressView, PhaseView, RequirementsRow, Snapshot } from "./snapshot.js";

/** What one piece of work in progress is. A `feedback` or `refresh` session belongs to the review it is for. */
export type WorkKind = "stage" | "feedback" | "refresh" | "review" | "phase" | "audit" | "preflight" | "pull_request" | "merge" | "plan_push" | "checking" | "preparing";
export type WorkState = HeaderPhaseState;
export interface WorkItem { key: string; kind: WorkKind; state: WorkState }

/** The state the marker and the header share: the first in the design's order that applies. */
export type RunStateName = "not_started" | "setting_up" | WorkState | "nothing_in_progress" | "merged" | "folder_missing";
export interface RunState {
  state: RunStateName;
  /** The work the marker names: every piece in that state, with the design's exceptions. */
  named: WorkItem[];
  /** Every piece of work in progress, in the order it is listed. */
  work: WorkItem[];
  /** The stop of the whole run that is named, the first when several stand. */
  runStop?: "plan" | "branch" | "billing" | "account" | "other" | "instruction" | "storage";
  /** The run waits for one press of Resume Kiln. */
  resumeKiln?: true;
  /** Nothing is in progress because the run is paused. */
  paused?: true;
}

/** Whether the run waits for the person over an instruction Kiln can't settle, or a write that failed, whatever its own steps are at (Kiln Run It Again, "What is held"). */
export const journalHoldsRun = (snapshot: Pick<Snapshot, "heldInstruction" | "storageFault">): boolean => !!snapshot.heldInstruction || !!snapshot.storageFault;

/** Which of the two reviews a row is: Kiln's own row, or the method's entry that makes that review. */
export const reviewOf = (row: RequirementsRow | undefined): "early" | "final" | undefined => row?.review ?? row?.addedByKiln;

/** A requirements row that is a stage of the plan or a review, as the plan counts them: feedback sessions, a review shown again and the Next stage row are not. One that is done without having named its stage is. */
export function countedStages(rows: readonly RequirementsRow[]): RequirementsRow[] {
  const seen = new Set<string>();
  return rows.filter(row => {
    if (row.key === "build" || row.key === "kiln:next" && row.state !== "done" || row.unnumbered || row.task === "feedback") return false;
    const review = reviewOf(row);
    if (review) { if (seen.has(review)) return false; seen.add(review); }
    return true;
  });
}

/** A row's number in the plan, from 1; undefined for one the plan doesn't count. A review shown again keeps its first number. */
export function stageNumber(rows: readonly RequirementsRow[], row: RequirementsRow): number | undefined {
  const at = countedStages(rows).findIndex(one => one === row || reviewOf(row) !== undefined && reviewOf(one) === reviewOf(row));
  return at < 0 || row.task === "feedback" ? undefined : at + 1;
}

export const stageKeyOf = (row: RequirementsRow) => row.activityId ? `req-${row.activityId}` : row.key;
/** The row of a stage by its key. `req-next` is the stage Kiln was about to start: the first the plan counts that isn't over, or the Next stage row. */
export const stageRow = (snapshot: Pick<Snapshot, "requirements">, key: string): RequirementsRow | undefined => {
  const rows = snapshot.requirements?.rows ?? [];
  return rows.find(row => stageKeyOf(row) === key) ?? (key === "req-next" ? rows.find(row => row.key !== "build" && row.task !== "feedback" && row.state !== "done") : undefined);
};

/** What the work of a key is. */
export function kindOf(snapshot: Snapshot, key: string): WorkKind {
  switch (activityKeyKind(key)) {
    case "requirements": {
      const row = stageRow(snapshot, key);
      return row?.task === "feedback" ? "feedback" : row?.refreshing ? "refresh" : reviewOf(row) ? "review" : "stage";
    }
    case "audit": return "audit";
    case "preflight": return "preflight";
    case "final_delivery": return "pull_request";
    case "merge": return "merge";
    case "plan_push": return "plan_push";
    default: return "phase";
  }
}

/** Whether this is a review waiting for the person, and not a session that writes its page, which can stop, wait or be interrupted like any other. */
export const reviewWaits = ({ feature }: Snapshot, item: WorkItem): boolean => item.kind === "review" && item.state === "needs_you" && (feature.state === "early_review" || feature.state === "final_review");

/** The billing stop's title while Kiln only couldn't read the account, which it reads again by itself: nothing waits for a decision (AC-STOP-03). */
export const ACCOUNT_UNREAD = "Kiln couldn’t check your Claude Code account";

/** Which stop of the whole run a title names; the engine gives each stop its title. */
export function stopOf(title: string): NonNullable<RunState["runStop"]> {
  return title === ACCOUNT_UNREAD ? "account" : /billing/i.test(title) ? "billing" : /phase plan/i.test(title) ? "plan" : /feature branch/i.test(title) ? "branch" : "other";
}

/** The stop of the whole run that `needsYou` is: the run's own, or a plan that couldn't be read, which a run doing one thing at a time records on its next work. */
function wholeRunStop(needsYou: NonNullable<Snapshot["needsYou"]>): RunState["runStop"] {
  if (needsYou.planRead) return "plan";
  if (activityKeyKind(needsYou.phaseId) !== "run") return undefined;
  const failing = needsYou.checks.filter(check => !check.passed).map(check => check.name);
  return failing.includes("Phase plan reads") ? "plan" : failing.includes("Feature branch current") ? "branch" : "other";
}

/** Work that hasn't started and only carries the stop of a plan that couldn't be read, so it is no work in progress. */
export const heldByPlan = (snapshot: Snapshot, key: string): boolean => !!snapshot.needsYou?.planRead && snapshot.needsYou.kind === "plan" && snapshot.needsYou.phaseId === key;

/** Whether the run is delivered, also while a push of the plan or a merge after it stops or waits, which takes the run out of Complete (Kiln Follow Your Run UI AC-JOURNEY-03), and no longer once a finished run is working again (AC-NOW-02). */
export const delivered = ({ feature }: Snapshot): boolean => feature.state === "complete" || feature.completedAt !== undefined && !feature.workingAgain;

/** Whether Start was pressed and Kiln sets the run up, from finished documents or from the requirements. */
export const settingUp = (snapshot: Snapshot): boolean => !!(snapshot.feature.settingUp || snapshot.documents?.starting || snapshot.requirements?.starting);

/** Whether any of the PRD's pull requests isn't read as merged. */
export const pullRequestsWait = (snapshot: Snapshot): boolean => {
  const pulls = snapshot.pullRequests ?? [];
  const read = snapshot.afterDelivery?.pullRequests ?? [];
  return pulls.length > 0 && !pulls.every(pull => read.find(samePull(pull))?.state === "merged");
};

/** Whether Kiln will merge without the person: chosen, not held back, by a critical finding still to come included, or refused since, and with no merge stopped on the way. What an earlier finish decided says nothing of a run that is working again. */
export function mergesByItself(snapshot: Snapshot): boolean {
  const { autoMerge, merge } = snapshot.afterDelivery ?? {};
  if (!snapshot.settings.autoMerge?.on || snapshot.settings.autoMerge.heldByCritical) return false;
  return !!snapshot.feature.workingAgain || (autoMerge?.outcome === undefined || autoMerge.outcome === "started") && merge?.state !== "stopped" && !waitingPulls(snapshot).closed;
}

/**
 * Whether a merge that hasn't begun waits because Kiln exits first: one Kiln starts by itself, or one
 * the person pressed just before (Kiln Follow Your Run UI AC-MERGE-01). It goes on once Kiln stays or
 * is opened again, and until then nothing of it runs.
 */
export function mergeHeldByExit(snapshot: Snapshot): boolean {
  const merge = snapshot.afterDelivery?.merge;
  if (snapshot.feature.state !== "complete" || !snapshot.exit?.holds || snapshot.restartReview || snapshot.current?.phaseId === "merge") return false;
  return merge && merge.state !== "done" ? (merge.state === "running" || merge.state === "interrupted") && merge.startedAt === undefined : pullRequestsWait(snapshot) && mergesByItself(snapshot);
}

/** Whether Kiln stops at the early review once it is made: chosen, and the PRD has no technical design yet, after which Kiln never goes back to it. */
export const stopsAtEarlyReview = ({ settings, requirements }: Snapshot): boolean => requirements?.earlyReviewAgain ? requirements.earlyReviewAgain === "stop" : settings.waitAtEarlyReview?.value !== false && !requirements?.designWritten;

/** Whether a finished run went on without a pull request Kiln could confirm (AC-WAIVE-01), rather than with all its work merged already. */
export const unconfirmedPull = (snapshot: Snapshot): boolean => delivered(snapshot) && !snapshot.pullRequests?.length && !snapshot.mergedBranches?.length && !!snapshot.waivers?.some(waiver => activityKeyKind(waiver.activityKey) === "final_delivery");

/** What runs side by side, each with its own controls: the phases in progress, after a preflight that stands beside them (AC-STOP-01). */
export const piecesInProgress = (snapshot: Snapshot): PhaseInProgressView[] => snapshot.inProgress?.length ? [...(snapshot.preflightBeside ? [snapshot.preflightBeside] : []), ...snapshot.inProgress] : [];

/**
 * Whether Resume Kiln is what a finished run waits for before a step it hasn't begun: the merge Kiln
 * starts by itself, an accepted continuation, or the check after a push (Kiln Run It Again
 * AC-HOLD-03). A merge or push of its own already open says its own words.
 */
export const finishedRunWaits = ({ restartReview, afterDelivery }: Pick<Snapshot, "restartReview" | "afterDelivery">): boolean =>
  !!restartReview && (!afterDelivery?.merge || afterDelivery.merge.state === "done") && (!afterDelivery?.planPush || afterDelivery.planPush.state === "done" || !!afterDelivery.planPush.pushed);

/** Every piece of work in progress, from the moment Kiln chooses it until its check has passed. */
export function workInProgress(snapshot: Snapshot): WorkItem[] {
  const { feature } = snapshot;
  const item = (key: string, state: WorkState): WorkItem => ({ key, kind: kindOf(snapshot, key), state });
  if (feature.state === "not_started" || feature.state === "folder_missing") return [];
  const single = feature.currentPhaseId ?? snapshot.current?.phaseId;
  const beside = piecesInProgress(snapshot);
  // One whose launch waits for the billing decision hasn't been interrupted: its card says what it waits for.
  if (beside.length) return beside.map(one => item(one.phaseId, one.launchHeldByBilling && one.headerState === "interrupted" ? "running" : one.headerState));
  if (feature.state === "complete") {
    // What Kiln would do next by itself hasn't begun, and nothing of it runs until Resume Kiln.
    if (finishedRunWaits(snapshot)) return [];
    const after = snapshot.afterDelivery;
    // What waited for usage when Kiln closed keeps its limit and its reset; Resume Kiln starts the wait again (AC-STOP-04).
    const waitsAgain = (key: string) => !!snapshot.restartReview && pressedWork(snapshot.restartReview).some(one => one.activityKey === key && one.action === "wait");
    const acceptance = snapshot.continuation?.acceptance?.state;
    if (after?.planPush && after.planPush.state !== "done") {
      if (after.planPush.state === "accepting") return [{ key: after.planPush.key, kind: "checking", state: "running" }];
      return [item(after.planPush.key, waitsAgain(after.planPush.key) ? "waiting" : afterState(after.planPush.state))];
    }
    if (acceptance === "preparing") return [{ key: "preparing", kind: "preparing", state: "running" }];
    if (acceptance === "blocked") return [{ key: "preparing", kind: "preparing", state: "needs_you" }];
    if (mergeHeldByExit(snapshot)) return [];
    if (after?.merge && after.merge.state !== "done") return [item("merge", waitsAgain("merge") ? "waiting" : afterState(after.merge.state))];
    // Between the end of the build and the merge Kiln starts by itself, nothing waits for the person.
    if (pullRequestsWait(snapshot)) return [item("merge", mergesByItself(snapshot) ? "running" : "needs_you")];
    return [];
  }
  const pauseNow = snapshot.liveControl?.pauseNow;
  if (pauseNow && (feature.state === "implementing" || feature.state === "needs_you")) return [item(pauseNow.activityKey, pauseNow.phase === "paused" && pauseNow.releasedAt ? "paused" : snapshot.current?.unconfirmed ? "unconfirmed" : "pausing")];
  // What Resume Kiln would only then start is no work in progress yet.
  const interrupted = snapshot.restartReview ? pressedWork(snapshot.restartReview).filter(one => one.action !== "start") : [];
  if (interrupted.length) return interrupted.map(one => item(one.activityKey, one.action === "wait" ? "waiting" : "interrupted"));
  if (snapshot.needsYou) return wholeRunStop(snapshot.needsYou) && snapshot.needsYou.planRead !== "beside_own" ? [] : [item(snapshot.needsYou.phaseId, "needs_you")];
  if (snapshot.restartReview) return [];
  if (snapshot.waiting) return [item(snapshot.waiting.phaseId, "waiting")];
  if (feature.state === "early_review" || feature.state === "final_review") {
    const kind = feature.state === "early_review" ? "early" : "final";
    const row = snapshot.requirements?.rows.findLast(one => reviewOf(one) === kind);
    return [{ key: row ? stageKeyOf(row) : `kiln:${kind}`, kind: "review", state: "needs_you" }];
  }
  if (feature.state === "paused") return [];
  if (snapshot.requirements) {
    const running = snapshot.requirements.rows.find(row => row.key !== "build" && row.state === "running");
    if (running) return [item(stageKeyOf(running), running.unconfirmed || snapshot.current?.unconfirmed ? "unconfirmed" : "running")];
    // Before that feedback has a session, an exit holds it back as it does a stage (AC-JOURNEY-03).
    if (snapshot.requirements.afterFinalFeedback && !snapshot.exit?.holds) return [{ key: "kiln:final", kind: "feedback", state: "running" }];
    return [];
  }
  return single ? [item(single, snapshot.current?.unconfirmed ? "unconfirmed" : "running")] : [];
}

/** What one press of Resume Kiln acts on, in order. */
export const pressedWork = (review: NonNullable<Snapshot["restartReview"]>) => review.phases ?? [review];
/** The same as pieces of work: those in progress as they stand, and what would only then start. */
export const pressedItems = (snapshot: Snapshot, work: readonly WorkItem[]): WorkItem[] =>
  snapshot.restartReview ? pressedWork(snapshot.restartReview).map(one => work.find(item => item.key === one.activityKey) ?? { key: one.activityKey, kind: planPushed(snapshot, one.activityKey) ? "checking" : kindOf(snapshot, one.activityKey), state: "interrupted" }) : [];
/** Whether this is a push of the plan that is done, with only the check for new phases after it left. */
export const planPushed = ({ afterDelivery }: Snapshot, key: string): boolean => afterDelivery?.planPush?.key === key && !!afterDelivery.planPush.pushed;

const afterState = (state: "running" | "unconfirmed" | "stopped" | "waiting" | "interrupted" | "done" | "accepting"): WorkState => state === "stopped" ? "needs_you" : state === "waiting" || state === "interrupted" || state === "unconfirmed" ? state : "running";

/**
 * The state of the run, with the work it names.
 *
 *   runState(building)  // { state: "running", named: [phase 3, phase 4], work: [phase 3, phase 4] }
 */
export function runState(snapshot: Snapshot): RunState {
  const { feature } = snapshot;
  if (feature.state === "folder_missing") return { state: "folder_missing", named: [], work: [] };
  // An instruction Kiln can't settle holds the whole run, whatever its work is at, and the work keeps its cards (Kiln Run It Again AC-HOLD-03).
  if (journalHoldsRun(snapshot)) return { state: "needs_you", named: [], work: workInProgress(snapshot), runStop: snapshot.storageFault ? "storage" : "instruction" };
  if (feature.state === "not_started") return { state: settingUp(snapshot) ? "setting_up" : "not_started", named: [], work: [] };
  const work = workInProgress(snapshot);
  const pausing = !!snapshot.liveControl?.pauseNow && !snapshot.inProgress?.length;
  const runStop = snapshot.runStops?.length ? stopOf(snapshot.runStops[0]!.title) : snapshot.needsYou && !pausing ? wholeRunStop(snapshot.needsYou) : undefined;
  // Resume Kiln acts on what it left beside a stop too, which the state still names first (AC-STOP-03).
  const resumeKiln = snapshot.restartReview ? { resumeKiln: true as const } : {};
  if (runStop) return { state: "needs_you", named: [], work, runStop, ...resumeKiln };
  const stopped = work.filter(one => one.state === "needs_you");
  if (stopped.length) return { state: "needs_you", named: stopped, work, ...resumeKiln };
  if (snapshot.restartReview) return { state: "interrupted", named: pressedItems(snapshot, work), work, ...resumeKiln };
  const state = (snapshot.preflightBeside ? BEHIND_PREFLIGHT : HEADER_ORDER).find(one => work.some(item => item.state === one));
  if (state) {
    // While the whole run is pausing or paused, every piece of work in progress is named.
    const whole = snapshot.pause?.run && (state === "pausing" || state === "paused");
    return { state, named: whole ? work : work.filter(item => item.state === state), work };
  }
  if (feature.state === "complete" && !mergeHeldByExit(snapshot)) return { state: "merged", named: [], work };
  return { state: "nothing_in_progress", named: [], work, ...(feature.state === "paused" ? { paused: true as const } : {}) };
}

/** Whether two name the same pull request. */
export const samePull = (one: { repository: string; number: number }) => (other: { repository: string; number: number }): boolean => one.repository === other.repository && one.number === other.number;

/** The run's pull requests with their readings, in the order they merge: the stated positions first, then as recorded. */
export function pullsInOrder(snapshot: Pick<Snapshot, "pullRequests" | "afterDelivery">): { pull: NonNullable<Snapshot["pullRequests"]>[number]; reading?: AfterDeliveryView["pullRequests"][number] }[] {
  const read = snapshot.afterDelivery?.pullRequests ?? [];
  return (snapshot.pullRequests ?? []).map(pull => { const reading = read.find(samePull(pull)); return { pull, ...(reading ? { reading } : {}) }; })
    .sort((a, b) => (a.reading?.order?.position ?? Number.MAX_SAFE_INTEGER) - (b.reading?.order?.position ?? Number.MAX_SAFE_INTEGER));
}

/** The pull requests that still wait, in the order they merge, as "Merge #42 and #118" names them. */
export function waitingPulls(snapshot: Snapshot): { numbers: number[]; closed: boolean } {
  const waiting = pullsInOrder(snapshot).filter(one => one.reading?.state !== "merged");
  const closed = waiting.filter(one => one.reading?.state === "closed");
  return { numbers: (closed.length ? closed : waiting).map(one => one.pull.number), closed: closed.length > 0 };
}
export const pullNumbers = (numbers: readonly number[]) => listed(numbers.map(number => `#${number}`));

/** A stage's number in the plan; none while the page has no plan to number it by. */
export const planNumber = (snapshot: Pick<Snapshot, "requirements">, row: RequirementsRow): number | undefined => snapshot.requirements?.plan.readAt === undefined ? undefined : stageNumber(snapshot.requirements.rows, row);

const rowOf = (snapshot: Snapshot, key: string): PhaseView | undefined => (snapshot.activities ?? snapshot.phases).find(row => row.id === key);

/** An audit in a sentence: "delivery audit loop 2", "fixing tests". */
export function auditWords(row: PhaseView | undefined): string {
  if (!row) return "audit";
  const loop = row.loops?.at(-1);
  return `${row.title.toLowerCase()}${loop && !row.fixing ? ` loop ${loop.number}` : ""}`;
}

/** A requirements stage in a sentence, as the header names it: "stage 2", "your feedback", "the review" made again, else its title. */
export function stageName(snapshot: Pick<Snapshot, "requirements">, key: string): string {
  const row = stageRow(snapshot, key);
  if (row?.task === "feedback") return "your feedback";
  if (row?.refreshing) return "the review";
  const number = row && planNumber(snapshot, row);
  return number ? `stage ${number}` : row?.key === "kiln:next" ? "the next stage" : row?.title ?? "requirements stage";
}

/** Work as the header names it: a stage by its number, a phase by its id. */
export function workName(snapshot: Snapshot, item: WorkItem): string {
  switch (item.kind) {
    case "phase": return `phase ${item.key}`;
    case "stage": case "review": return stageName(snapshot, item.key);
    case "feedback": return "your feedback";
    case "refresh": return "the review";
    case "audit": return auditWords(rowOf(snapshot, item.key));
    case "preflight": return "preflight";
    case "pull_request": return "the pull request";
    case "merge": return "the merge";
    case "plan_push": return "pushing the plan";
    case "checking": return "checking for new phases";
    case "preparing": return "preparing the new phases";
  }
}

/** Feedback being worked in, or a review made again: in a sentence, as the marker and the header say it. */
export const refreshWords = (snapshot: Snapshot, item: WorkItem) => item.kind === "refresh" && stageRow(snapshot, item.key)?.refreshing === "recheck" ? "refreshing the review" : "working your feedback in";

/** Running work as the marker names it: a stage by its title. */
export function workTitle(snapshot: Snapshot, item: WorkItem): string {
  return stageRow(snapshot, item.key)?.title ?? workName(snapshot, item);
}

/** Several pieces of work by name, phases together: "phases 3 and 4", "preflight and phase 3". */
export function workNames(snapshot: Snapshot, items: readonly WorkItem[]): string {
  const phases = items.filter(one => one.kind === "phase").map(one => one.key);
  return listed([...items.filter(one => one.kind !== "phase").map(one => workName(snapshot, one)), ...(phases.length ? [phasesWord(phases)] : [])]);
}
