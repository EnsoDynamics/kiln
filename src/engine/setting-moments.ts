// The moments the Settings tab's rows and the Models tab's rows turn on (Kiln Follow Your Run UI
// AC-SETTINGS-01, AC-MODELS-04; technical design "Rows and When They Can Change" and "Rows That Are
// Over"), read from the PRD's record and the few facts only the engine holds.

import { limitFloor } from "../state/audit-loops.js";
import { MERGE_KEY, planPushKey } from "../state/activity-keys.js";
import type { PrdRecord } from "../state/records.js";
import { mergeOffer, openAfterDeliveryKey, openMerge, openPlanPush } from "./delivery-reading.js";
import type { ExecutionSummary } from "./continuation-state.js";
import { deliveryEnabled } from "./development-delivery.js";
import { offersContinue } from "./new-phases-wording.js";
import type { RequirementsStanding, SettingMoments } from "./setting-rows.js";
import { earlyReviewComing } from "../requirements/stages.js";

export interface MomentFacts {
  /** A process of the session that opens the final pull request has run, and one of the merge session. */
  pullRequestRan: boolean;
  mergeRan: boolean;
  /** The launch of one of the two under way, its process not started yet. */
  launching?: "pull_request" | "merge";
  /** The review the person is at, as the page says it. */
  atReview?: { kind: "early" | "final"; refreshing?: "feedback" | "recheck" };
  newPhases?: "offered" | "accepted";
  /** A finished run that works again: the settings of the finish to come are open, and the earlier one's merge fixes nothing. */
  workingAgain?: true;
  /** Kiln exits after the current step, so nothing new starts until it is opened again. */
  exiting?: true;
  settingUp: boolean;
  cloud: boolean;
  /** A Start that failed partway fixed the branch and folders, or every base with them. */
  branchFixed?: "names" | "bases";
  /** At the final review, a repository's base branch, a question about its checkout, the check after freeing a branch name, or the offer to bring the branch up to date is still open. */
  repositoriesOpen?: true;
  /** An earlier run of Kiln's on this PRD ran requirements stages. */
  requirementsByKiln?: boolean;
  /** The PRD's folder holds its technical design. */
  designWritten?: boolean;
}

/** Whether a stage's report, or where the requirements stand, says the PRD is refined. */
export function prdRefined(record: Pick<PrdRecord, "requirements">): boolean {
  const state = record.requirements;
  return !!state && (!!state.standing && "milestones" in state.standing && state.standing.milestones.some(m => m.name === "prd_refined")
    || state.stages.some(stage => stage.report?.milestones?.some(m => m.name === "prd_refined")));
}

/** Whether the design was ready before Kiln's run began: the PRD was begun by then, whether or not a plan was known to list its stages from, and none of Kiln's sessions was to make it ready or did. */
export function designBefore(record: Pick<PrdRecord, "requirements" | "requirementsBefore">): boolean {
  const state = record.requirements;
  return !!state && (!!state.begunBefore || !!record.requirementsBefore?.length) && !state.reachedByKiln.includes("design_ready") && !state.stages.some(stage => stage.reaches.includes("design_ready"));
}

/**
 * What the latest earlier run of Kiln's that ran requirements stages says of them, for a run that
 * goes on after it and has none of its own; undefined when no run did. A run that can't be read is passed over.
 *
 *   earlierRequirements(record, summary => readExecution(directory, summary).record)  // { designBefore: false }
 */
export function earlierRequirements(record: PrdRecord, read: (summary: ExecutionSummary) => PrdRecord): { designBefore: boolean } | undefined {
  if (record.requirements) return undefined;
  for (const summary of [...record.continuation?.executions ?? []].reverse()) {
    let archived: PrdRecord;
    try { archived = read(summary); } catch { continue; }
    if (archived.requirements?.stages.length) return { designBefore: designBefore(archived) };
  }
  return undefined;
}

/**
 * Where the PRD's requirements stand: done before this run, by hand or by an earlier run of Kiln's,
 * or where this one is with its two reviews. Kiln never stops at the early review of a PRD whose
 * technical design a person wrote before the run.
 */
export function requirementsStanding(record: PrdRecord, atReview: MomentFacts["atReview"], { byKiln = false, designWritten = false }: { byKiln?: boolean; designWritten?: boolean } = {}): RequirementsStanding {
  const state = record.requirements;
  if (!state) return { before: true, ...(byKiln ? { byKiln: true as const } : {}) };
  const refined = prdRefined(record);
  const past = state.phase === "final_review" || state.phase === "closed" || atReview?.kind === "final";
  const here = atReview?.refreshing === "recheck" ? "refreshing" : atReview?.refreshing ? "working" : "here";
  const again = past ? undefined : earlyReviewComing(state, designWritten);
  const early = atReview?.kind === "early" ? here
    : record.requirementsBefore?.some(row => row.key === "kiln:early") ? "before"
    : again ? again === "stop" ? "stops_again" : "refreshes_again"
    : state.earlyReviewHeld || past ? "passed"
    : designWritten ? record.startedAt === undefined || state.begunBefore || record.origin?.kind === "prd" ? "before" : "passed" : "ahead";
  const final = state.phase === "closed" ? "done" : atReview?.kind === "final" ? here : "ahead";
  return { refined: refined || state.earlyReviewHeld || past, early, final };
}

/** What the latest check of a finished run's plan found, the one before while another check runs. */
const offerRead = ({ completedPlanCheck: check }: PrdRecord) => check?.status === "checking" ? check.result ?? check.earlierResult : check?.result;

/** The run finished, and nothing since has given it work to do again. */
export const finishedRun = (record: PrdRecord): boolean => record.completedAt !== undefined && (!deliveryEnabled(record) || record.developmentDelivery?.currentComplete === true);
/** The run finished earlier and has work to do again, apart from a merge or push after delivery. */
export const worksAgain = (record: PrdRecord): boolean => record.completedAt !== undefined && !finishedRun(record) && !openAfterDeliveryKey(record);

/**
 * Whether a finished run offers new phases, or was told to go on with them, for its settings and
 * models: an accepted offer fixes them until the new run starts or a new offer replaces it. A push
 * of the plan whose agent never ran leaves them open, as any launch does.
 */
export function newPhasesStanding(record: PrdRecord, processRan: (key: string) => boolean): MomentFacts["newPhases"] {
  if (!record.completedAt) return undefined;
  const result = offerRead(record);
  const continuation = record.continuation;
  const accepted = continuation?.acceptances.find(row => row.id === continuation.currentAcceptanceId && row.completedExecutionId === record.executionId);
  if (accepted?.state === "preparing" || accepted?.state === "blocked" && !(result?.proposal && result.proposal.id !== accepted.proposalId && offersContinue(result))) return "accepted";
  const push = openPlanPush(record);
  if (push) {
    const key = planPushKey(push.operationId);
    return !processRan(key) && (record.phases[key]?.stop || record.billing?.hold?.phaseKey === key) ? "offered" : "accepted";
  }
  return finishedRun(record) && !openAfterDeliveryKey(record) && offersContinue(result) ? "offered" : undefined;
}

/**
 * Where the run stands for its settings and models. Once reached a moment stays reached: each is
 * read from what the record keeps, never from what is working now.
 *
 *   settingMoments(record, facts).buildOver  // true once the session opening the final pull request has run
 */
export function settingMoments(record: PrdRecord, facts: MomentFacts): SettingMoments {
  const complete = record.completedAt !== undefined && !facts.workingAgain;
  // A finished run that works again reads the limits afresh until its next pull request session.
  const released = !!facts.workingAgain && !facts.pullRequestRan;
  const offer = complete ? mergeOffer(record).kind : undefined;
  const nothing = offer === "nothing"; const merged = offer === "all_merged" || nothing;
  const auto = complete ? record.afterDelivery?.autoMerge : undefined;
  // A merge Kiln opened that stopped before its agent ran, or a pull request closed meanwhile, waits for the person too, as `mergesByItself` has it.
  const mergeStopped = !!openMerge(record) && (!!record.phases[MERGE_KEY]?.stop || record.billing?.hold?.phaseKey === MERGE_KEY);
  const mergeHeld = auto?.outcome === "held" || auto?.outcome === "refused" || mergeStopped || offer === "closed";
  const mergeAhead = complete && !facts.mergeRan && !merged && !mergeHeld && (!!openMerge(record) || !!record.settings.autoMerge && !record.autoMergeNextRun);
  return {
    requirements: requirementsStanding(record, facts.atReview, { byKiln: !!facts.requirementsByKiln, designWritten: !!facts.designWritten }),
    runStarted: record.startedAt !== undefined,
    buildOver: complete || facts.pullRequestRan,
    pullRequestOpen: complete,
    mergeStarted: complete && (facts.mergeRan || merged),
    merged,
    ...(mergeHeld ? { mergeHeld: true as const } : {}),
    ...(facts.exiting && mergeAhead ? { mergeWaitsForExit: true as const } : {}),
    ...(facts.launching ? { launching: facts.launching } : {}),
    ...(facts.newPhases ? { newPhases: facts.newPhases, ...(offerRead(record)?.startFrom ? { startFrom: true as const } : {}) } : {}),
    ...(facts.branchFixed ? { branchFixed: facts.branchFixed } : {}),
    ...(facts.repositoriesOpen ? { repositoriesOpen: true as const } : {}),
    ...(facts.settingUp ? { settingUp: true as const } : {}),
    ...(facts.cloud ? { cloud: true as const } : {}),
    loopFloor: { delivery: limitFloor(record, "delivery", released), test: limitFloor(record, "test", released) },
  };
}
