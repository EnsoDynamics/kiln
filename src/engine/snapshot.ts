import { holdOn } from "../live/holds.js";
import { phasesRunOf, type PhasesRunView, type ParallelMaximum } from "../state/phases-run.js";
import type { ParallelEstimate } from "./parallel-estimate.js";
import { journalHoldsRun } from "./run-words.js";
import { atMergeBack, HEADER_ORDER, isStoppedDependency, type HeaderAddition, type HeaderPhaseState, type HeaderView, type PlanWaitView, type RunsAloneView, type UnconfirmedView } from "./parallel-view.js";
import { PLAN_CHECK } from "./waivers.js";
import type { Schedule, ScheduleWait } from "./phase-schedule.js";
import { editorKey } from "../models/cursor-choice.js";
import { cursorModelArguments } from "../session/cursor-admission.js";
import { expectedStage, nextStageKey, type FeedbackMessage, type RequirementsOrigin } from "../requirements/stages.js";
import { plannedRows as planRows } from "../requirements/rows.js";
import { planKeys } from "../requirements/plan.js";
import type { PhaseRecoveryView } from "./phase-recovery.js";
import { auditName, auditNameFacts, recordedAuditName } from "../audit/audit-names.js";
import type { ReopenCheck } from "./reopen-check.js";
import type { StoppedAuditView } from "./stopped-audit.js";
import { conversationBegan, interruptedReopening, reopeningCutOff, lastRecordedRun, lastRunIndexThatRan, launchFailure, runBegan, type LaunchFailure, type WorkRead } from "./stopped-phase.js";
import { earlierLaunches, failedUnsent, type EarlierLaunch } from "./launch-again.js";
import { runLastOutputAt } from "../session/claude-session.js";

import type { BillingView } from "../billing/authority.js";
import type { BillingCard } from "../billing/cards.js";
import { billingCards } from "./billing-cards.js";
import { accountsView } from "./accounts.js";
import type { AccountsView } from "./accounts-view.js";
import { reviewedCodexHome } from "../billing/provider-terms.js";
import { RESULT_CHECK } from "../audit/admission.js";
import { activityHistory, acceptedAudit, auditKey as auditKeyOf, effectiveAudit, hasEffectiveResult, latestTestContinues } from "../audit/workflow.js";
import { countedAudit } from "../audit/effective-result.js";
import { waitingBatches, waitingBatchKey } from "../audit/fix-plan.js";
import type { CountedByHand } from "./counted-audits.js";
import { stepsAfter } from "./next-steps.js";
import { AuditStore } from "../audit/storage.js";
import { personItems, settledLines } from "../audit/person-items.js";
import type { WorkSnapshot } from "../audit/contracts.js";
import { simpleCommands } from "../session/bash-command.js";
import { DELIVERY_CHECK, deliveryEnabled, finishedBy } from "./development-delivery.js";
import { sameOwner, type DevelopmentSettings, type MergeTarget } from "../state/development-delivery.js";
import { AGENT_IDS, AGENT_NAMES, type AgentId } from "../state/records.js";
import { everyThreshold, type Thresholds } from "../models/thresholds.js";
import { modelModeOf, namesAntigravity, readModelDefaults, oneModelOf, settingsRevision, shippedDefaults, type FallbackUse, type ModelMode } from "../models/model-defaults.js";
import { familyName, resolveFamily, startChoice } from "../models/resolver.js";
import type { AgentAccount } from "../agents/metadata.js";
import { readSessionRecord, STEP_LABELS, type StepName } from "../state/records.js";
import { optionalStepOf, stepsOffOf, stepsOn, type OptionalStep, type RowSkips } from "../state/optional-steps.js";
import type { FallbackView, LaunchDecisionView, ModelView, TierView } from "./activity-models.js";
// The Snapshot every screen renders from (technical design, "Snapshot"), built from the
// engine's record, the plan as last read, what the engine is doing, and the account and model
// list once they have arrived.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { overviewFile } from "../requirements/git.js";
import { countAssumptions, countDesignCitations, countPrdCriteria } from "../plan/document-counts.js";
import { leavesOf, phaseDocumentCount, type PhasePlan, type PlannedPhase } from "../plan/phase-plan.js";
import { auditRecoveryPrompt, codexSessionPrompt, freshSessionPrompt, pullRequestSessionPrompt, resumePrompt } from "../session/prompts.js";
import { readOutputLines } from "../session/claude-session.js";
import { runTiming, type Timing } from "../session/timing.js";
import { stepStates, stopExcerpt, type OutputLine } from "../session/session-output.js";
import { automaticResumeSchedule, blockingRow, limitRow, UNKNOWN_LIMIT_LABEL } from "../session/usage-limit.js";
import { antigravityWaitSchedule, stoppingAndBlocking } from "./antigravity-limits.js";
import type { StartCheckReport } from "../start-checks.js";
import { deliveryWaiting, latestPlanPush, mergeOffer, openAfterDeliveryKey, type MergeOffer, type PlanPushActivity } from "./delivery-reading.js";
import { closedOfferLine, mergeNote, unreadableLine } from "./merge-wording.js";
import { baseBranchLines } from "./base-branch-sync.js";
import { isAfterDeliveryKey, isPlanPushKey, MERGE_KEY, planPushKey } from "../state/activity-keys.js";
import { readAcceptance } from "./continuation-state.js";
import { applyWaivers, AUDIT_WARNING, checkCounts, effectiveRecordedClosed, KNOWN_PROBLEM_CHECKS, NO_REPORT_WARNING, PLAN_WARNING, type AuditWaiverResult, type MarkCompleteOffer, type WaivedItem, type Waiver, type WaiverSource } from "./waivers.js";
import { activityLoops, auditLoopsView } from "./loop-view.js";
import { closedKinds, closingAudits, limitOf, limitsInForce, LOOP_STOP_LINE } from "../state/audit-loops.js";
import { PR_PHASE_KEY, type CheckRun, type CheckResult, type PrdRecord, type Effort, type PullRequestFacts, type MergedBranchFacts, type DeliveryHistory, type RecordedPlanPhase, type RepositoryKind, type SessionRecord, type StopKind, type StopLimit } from "../state/records.js";
import type { Engine, HeldInstruction, RepositoryCommits } from "./engine.js";
import { processConfirmed } from "./lane.js";
import type { ExecutionSummary } from "./continuation-state.js";
import { judgedPhase, recordedLeaves } from "./plan-reading.js";
import { baseFor, displayPath, expandHome, type FieldErrors } from "./worktree-setup.js";
import { labelAmong } from "./repository-labels.js";
import type { Question } from "./repository-finding.js";
import type { OwnStep, RefusedAction, SavedQuestion } from "../state/records.js";
import type { HomeView } from "../home/home-link.js";
import { questionLabel } from "./plan-repositories.js";
import { noticeLines } from "./compatibility-notices.js";
import type { CatchUpOffer, StartPreview } from "./start-from.js";
import { activityKeyKind, isPhaseKey, isPreflightKey, RUN_KEY } from "../state/activity-keys.js";
import { fallbackView, launchDecisionView, ranOnView, PLANNED_AUDITS_KEY, PLANNED_PREFLIGHT_KEY, PLANNED_STAGE_PREFIX, sessionChoice, tierView } from "./activity-models.js";
import { keyOf as preflightKeyOf, preflightFound, preflightSettled, PREFLIGHT_TITLE, type PreflightOutcome } from "./preflight.js";

import { DELIVERY_TITLE, MERGE_TITLE, PLAN_PUSH_TITLE, PR_TITLE } from "./run-words.js";
import { agentMessage } from "../session/run-verdict.js";
export { PR_TITLE };

export type FeatureState = "early_review" | "final_review" | "not_started" | "implementing" | "paused" | "needs_you" | "waiting" | "complete" | "folder_missing";

/** The Folder missing page's facts (missing worktree recovery, "Interfaces"); the setup panel joins it in Phase 2. */
export type FolderMissingSnapshot = Omit<import("./folder-facts.js").FolderMissingView, "existingBranch" | "reads"> & {
  /** The setup panel (AC-SETUP-01 to 03, 07), or why it can't suggest a start (AC-FACTS-03, AC-SETUP-02). */
  panel?: import("./folder-setup.js").PanelView;
  /** What a Start that failed partway did, and what remains (AC-SAFE-01). */
  startProgress?: { done: string[]; remaining: string[]; error: string };
  /** Whether the folder can be put back could not be told, because a read it depends on failed (AC-FACTS-03). */
  restoreUnknown?: true;
  /** The stopped phase's last completion results, shown only as history with when they were checked (AC-GONE-02). */
  stoppedResult?: { phaseId: string; checkedAt: string; passed: number; failed: number };
  /** The completion results recorded when the phase waiting for usage was last judged, shown only as history (AC-GONE-02). */
  waitingResult?: { phaseId: string; checkedAt: string; passed: number; failed: number };
};

/**
 * A usage limit as the waiting screen and a usage-limit Needs you show it (usage-limit recovery
 * AC-LIMIT-01 to 03, technical design "Snapshot"). `account` is the reading the Claude account
 * panel holds, once one started after the refusal; `percent` the stopping limit's row in it;
 * `atLimitUntil` that row's reset while it reads 100%; `blockingLimit`, on the waiting screen once
 * the reset has passed, another row at 100% that still keeps the account from having usage left.
 */
export interface LimitView {
  agentId?: AgentId;
  recovery?: { state: "allowed" | "blocked" | "unknown"; reason: string };
  allowances?: AgentAccount["limits"];
  allowancesObservation?: { observedAt: string | null; state: "current" | "stale" | "unavailable"; reason: string | null };
  label: string;
  resetsAt?: string;
  resetPassed: boolean;
  /** Effective reset plus the provider buffer; absent time means no reliable countdown. */
  automaticResume?: { label: string; at?: string };
  account?: { email?: string; plan?: string; error?: string; percent?: number; at: string; atLimitUntil?: string };
  blockingLimit?: { label: string; resetsAt?: string };
}
/**
 * A progress step as shown. `skipped`: a step the phase skips, from the phase's record, on every
 * agent; `askedToSkip`: a step that started in a phase asked to skip it (Kiln Optional
 * Implementation Steps AC-SHOW-01, AC-SHOW-02).
 */
type StepView = { name: string; state: "finished" | "current" | "unreached" | "observed" | "unobserved" | "skipped"; startedAt?: string; askedToSkip?: true };

export interface SessionIdentityView {
  agentId?: AgentId;
  agent?: string;
  providerSessionId?: string;
  requested?: { model: string; effort?: string };
  effective?: { model: string; effort?: string };
  observed?: import("../state/records.js").CodexTurnExecution[];
  recoveryObserved?: import("../state/records.js").CodexTurnExecution[];
  historyError?: string;
  originalAccount?: import("../state/records.js").CodexAccountProvenance;
  attemptAccount?: import("../state/records.js").CodexAccountProvenance;
  cleanupWarning?: string;
  cleanupFailure?: string;
  failure?: string;
  humanRequests?: import("../state/records.js").CodexRunFacts["humanRequests"];
  resumeError?: string;
  /** The launches that ended before the session began, which Kiln made again by itself (Kiln Run It Again AC-RETRY-02). */
  earlierLaunches?: EarlierLaunch[];
}

/** A session's identity with the launches Kiln made before the one that began it, once it has begun. `read` finds the activity's other sessions. */
function sessionDetails(engine: Engine, key: string, session: SessionRecord, read = (id: string) => engine.sessionRecord(key, id)): SessionIdentityView {
  const earlier = earlierLaunches(session, read);
  return { ...sessionIdentity(session), ...(earlier.length ? { earlierLaunches: earlier } : {}) };
}

export function sessionIdentity(session: SessionRecord): SessionIdentityView {
  const attempt = session.runs.at(-1);
  if (session.agentId === "cursor") return {
    agentId: "cursor", agent: AGENT_NAMES.cursor,
    ...optional("providerSessionId", session.cursor?.chatId),
    ...(session.cursor ? { requested: { model: session.cursor.launchSpec } } : {}),
    ...(attempt?.cursor?.confirmedModel ? { effective: { model: attempt.cursor.confirmedModel } } : {}),
    ...optional("failure", attempt?.cursor?.failure),
  };
  if (session.agentId === "antigravity") {
    const confirmed = attempt?.antigravity?.confirmed;
    return {
      agentId: "antigravity", agent: AGENT_NAMES.antigravity,
      ...optional("providerSessionId", session.antigravity?.conversationId),
      requested: { model: session.model, ...optional("effort", session.effort) },
      ...(confirmed ? { effective: { model: confirmed.model, ...optional("effort", confirmed.effort) } } : {}),
      // Why the saved conversation couldn't be opened, in `agy`'s own words (Kiln Antigravity CLI, "Whether the conversation still exists").
      ...optional("resumeError", session.antigravity?.resumeError),
      // Why Kiln ended the session, which isn't the agent's last message.
      ...(attempt?.result?.subtype === "antigravity_stop" ? optional("failure", attempt.result.text) : {}),
    };
  }
  const run = attempt?.codex;
  return {
    agentId: session.agentId ?? "claude_code", agent: AGENT_NAMES[session.agentId ?? "claude_code"],
    ...optional("providerSessionId", session.conversation?.threadId),
    ...(session.agentId === "codex" ? { requested: { model: session.model, ...optional("effort", session.effort) } } : {}),
    ...optional("effective", run?.effective), ...optional("observed", run?.observed),
    ...optional("recoveryObserved", session.codex?.recoveryObserved), ...optional("historyError", session.codex?.historyError),
    ...optional("originalAccount", session.codex?.originalAccount), ...optional("attemptAccount", run?.account),
    ...optional("cleanupWarning", run?.cleanupWarning), ...optional("cleanupFailure", run?.cleanupFailure),
    ...optional("failure", run?.failure), ...optional("humanRequests", run?.humanRequests), ...optional("resumeError", session.codex?.resumeError),
  };
}

/**
 * The actions Antigravity CLI asked permission for in any run of a session, which Kiln refused
 * (Kiln Antigravity CLI AC-RUN-03): a conversation belongs to its session, so a stop shows those
 * of every run. Undefined when there are none.
 *
 *   refusedActionsOf(session)  // [{ tool: "run_command", action: "git push --force origin main", at: "2026-12-17T15:31:02Z" }]
 */
export function refusedActionsOf(session: Pick<SessionRecord, "runs">): RefusedAction[] | undefined {
  const refused = session.runs.flatMap(run => run.antigravity?.refusals ?? []).map(({ tool, action, at }) => ({ tool, action, at }));
  return refused.length ? refused : undefined;
}

export interface DocumentsFound {
  prd: { file: string; criteriaCount: number; firstLabel?: string; lastLabel?: string };
  /** Absent only on a page a reset built, when the start checks could not read it (run restart AC-RESET-04). */
  design?: { file: string; criteriaCited: number };
  assumptions: { file: string; total: number; notYetConfirmed: number } | null;
  /** Absent only on a page a reset built, when the plan could not be read (run restart AC-RESET-04). */
  plan?: {
    phaseDocCount: number;
    leafCount: number;
    closedCount: number;
    /**
     * `repositories`: the names on each document's `**Repositories:**` line (multi-repo AC-REPO-03);
     * `attended` and `earlyMerge`: its `**Attended:**` and `**Early merge:**` lines' text (build preflight AC-ATTEND-01, AC-ATTEND-05).
     */
    phases: { id: string; title: string; splitInto?: string[]; closed: boolean; repositories: string[]; attended?: string; earlyMerge?: string;
      /** A phase with no child phases: its tag and the model it will run on (Kiln Phase Model Tiers AC-TIER-02, AC-PICK-02). */
      tier?: TierView; model?: ModelView;
      /** What the phase will skip, or skipped in an earlier execution (Kiln Optional Implementation Steps AC-SHOW-03). */
      skips?: RowSkips }[];
  };
  /** Links in the requirements Kiln won't follow, when there are any: neither a passed nor a failed check (Kiln Linked Documents AC-LINK-04). */
  unfollowedLinks?: { target: string; from: string; reason: string }[];
  /** A failed row, on a page a reset built, names the check in `kiln run`'s words (run restart AC-RESET-04). */
  /** `locate`: the unpassed "<n> repository to locate", which a question answers rather than a fix (find repositories anywhere AC-SEE-01). */
  checks: { name: string; passed: boolean; text?: string; locate?: true }[];
  /** On a page a reset built: a start check failed, so Start is unavailable until a reload finds them all passing. */
  checksFailed?: true;
  /** Where Kiln starts from (run restart AC-FROM-01 to 05, AC-CURRENT-01); absent until the first preview finishes. */
  start?: StartView;
}

/** Documents found's Start from, for the chosen starting point (run restart "Interfaces", Snapshot). */
export interface StartView {
  from: "new" | "existing";
  bringUpToDate: boolean;
  previewId: string;
  /** Every name, available or not; the selected name's message is `settings.fieldErrors.featureBranch`. */
  branches: { name: string; available: boolean }[];
  /** Where the plan is read: the start commit. */
  planSource?: { kind: "base" | "branch" | "base_after_catch_up"; branch: string; sha: string };
  repositories: { name: string; hasBranch: boolean; aheadOfOrigin?: number; pullRequest?: { number: number; url: string } | { unknown: string }; worktree?: { path: string; adopted: boolean; uncommittedFiles?: number } }[];
  /** The audits run by hand that Start will count as done (Kiln Pick Up Work Built by Hand AC-HAND-01). */
  countedByHand?: CountedByHand[];
  /** Several repositories with existing worktrees: the one folder holding them, fixed. */
  workspaceFolder?: string;
  closedCount: number;
  startAt?: { id: string; title: string };
  catchUp?: CatchUpOffer;
}

export interface PhaseView {
  activityId?: string;
  /** Why the activity last launched, or tried to launch, where it did, on a row with no Details to carry it: held or stopped before its first session (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04). */
  launchDecision?: LaunchDecisionView;
  kind?: "implementation" | "delivery_audit" | "test_audit" | "final_delivery" | "preflight" | "merge" | "plan_push";
  /** The archived execution a Push the plan row's session ran in, for its session links (Kiln After Delivery, "Activation and the row"). */
  executionId?: string;
  /** A Preflight row (build preflight "Interfaces"). */
  preflight?: {
    /** Absent when no report has been read: running, or marked complete before a session reported. */
    outcome?: PreflightOutcome;
    /** "Nothing to settle" | "Ended without a report". */
    found?: string;
    /** Why a no_report preflight launched no session for its last attempt. */
    reason?: string;
  };
  /** Identifiers only; a person reads the title and line (Kiln After Delivery AC-AUDIT-01). */
  round?: number;
  continuationIndex?: number;
  /**
   * A session of test fixes: the test audit loop that started its chain, its place in that chain,
   * from 1, and on a batch its number, the plan's current count and its gaps (Kiln Planned Test Fix
   * Batches, "Interfaces"). A batch that has not started carries it too, with `plannedActivity`.
   */
  fixing?: { loop?: number; session: number; batch?: { number: number; of: number; gaps: number } };
  audit?: { outcome?: string; summary?: string; checks: CheckResult[]; criteria: { key: string; status: string; findings: string[] }[]; repositories: { name: string; label?: string; revision: string }[]; blockers: string[]; pendingActions: string[];
    /** Items an accepted audit left for a person while Kiln carried on, and whether any is still waiting (AC-NEUTRAL-03). */
    personItems?: { count: number; waiting: boolean };
    /** Items this audit settled, each as "<problem> Listed by <audit>, settled by <audit>: <how>". */
    settledItems?: string[] };
  outputLineCount?: number;
  id: string;
  title: string;
  file: string;
  state: "planned" | "next" | "implementing" | "needs_you" | "waiting" | "done" | "split";
  /** Kiln can't tell whether its session still runs (Kiln Run It Again AC-LIVE-01): the row reads Checking session and its clock stands still. */
  unconfirmed?: UnconfirmedView;
  /** A row for an audit or the pull request session Kiln hasn't allocated yet (AC-PICK-02): no steps, timing or details. */
  plannedActivity?: true;
  splitInto?: string[];
  /** The phase document's `**Attended:**` text, closed or not (build preflight AC-ATTEND-01): the Needs you there marker. */
  attended?: string;
  /** With In parallel chosen, what a phase that hasn't started waits for (Kiln Parallel Phases AC-PAGE-04). */
  waits?: PlanWaitView;
  /** With In parallel chosen, why a phase that runs alone does, started or not; absent once done (AC-PAGE-04). */
  runsAlone?: RunsAloneView;
  /** The phase's own workspace, which Kiln couldn't remove once its work had merged back, and why (Kiln Parallel Phases AC-TREE-02). */
  workspaceKept?: { folder: string; branch: string; reason: string };
  /** A phase with no child phases: its Model tier tag (Kiln Phase Model Tiers AC-TIER-02). */
  tier?: TierView;
  /** What the activity will run on, runs on or ran on (AC-PICK-02); absent on rows that aren't Kiln activities. */
  model?: ModelView;
  sessionStartedAt?: string;
  timing?: Timing;
  doneAt?: string;
  pushedSha?: string;
  finishedByPerson: boolean;
  /** A multi-repository PRD's Done: how many repositories the phase pushed to, in place of its pushed commit (AC-PRS-03). */
  pushedRepositoryCount?: number;
  /** Checks met only through a waiver in this activity's completion (AC-WAIVE-10): "Complete · N check(s) waived". */
  waivedChecks?: number;
  /** The waived completion's check list, marked, with its counts (AC-WAIVE-10). */
  waivedCompletion?: { checks: CheckResult[]; counts: CheckCounts };
  /** The waivers that count on this activity: its own, and a `continued` one on it once complete. */
  waivers?: WaiverView[];
  /** Warning markers beside its status (AC-WAIVE-04, AC-WAIVE-12). */
  warnings?: { kind: WaiverWarningKind; text: string }[];
  /** An audit counted from work done by hand: the commit that recorded it. Its row has no model, loop or session (Kiln Pick Up Work Built by Hand AC-HAND-02). */
  byHand?: { commit: string; committedAt: string; subject: string };
  /** The loop this audit activity is, with the limit in force (Kiln Deliver When Audit Loops Run Out AC-STOP-05). */
  loops?: import("./loop-view.js").ActivityLoopView[];
  /** Skipped under a waived plan problem (AC-WAIVE-04): not built, counted as closed. */
  skippedByWaiver?: true;
  /** An implementation phase's skipped steps, skipping or to skip, and those it ran though asked to skip (Kiln Optional Implementation Steps AC-SHOW-03). */
  skips?: RowSkips;
  /** An audit's planned row whose limit in force is 0: it says skipped in place of its model (AC-ZERO-03). */
  skippedByLimit?: true;
  /** The merge row while its session is held at the restart review (Kiln After Delivery "Display Contract"), or a parallel phase not picked up yet after a restart: it reads Interrupted. */
  interrupted?: true;
  details?: SessionIdentityView & Pick<LaunchDecisionView, "claudeCodeMissing" | "substituteSlot" | "savedPrimary" | "unlaunched"> & {
    from: string;
    to?: string;
    model: string;
    effort?: Effort;
    worktree: string;
    branch: string;
    commitCount?: number;
    latestCommit?: string;
    sessionId: string;
    /** A multi-repository PRD: each repository with commits in the phase, in list order (AC-PRS-03). */
    repositories?: RepositoryDetails[];
    /** The launch decision it started on, kept after it finishes (Kiln Phase Model Tiers AC-FALLBACK-03). */
    fallback?: FallbackView;
  };
}

/** A saved waiver as the screens show it (AC-WAIVE-08, AC-WAIVE-10). */
export interface WaiverView {
  id: string;
  at: string;
  activityKey: string;
  /** The activity's name in a sentence: "Phase 3", "Final delivery", "Delivery audit". */
  activity: string;
  effect: "completed" | "continued";
  source: WaiverSource;
  /** The check run Mark complete was offered on. */
  checkRun: { id: string; at: string };
  items: WaivedItem[];
}

export type WaiverWarningKind = "plan_problem_waived" | "audit_problem_waived" | "no_audit_report";

/** Check counts with waived checks reported separately (AC-WAIVE-10). */
export interface CheckCounts { passed: number; waived: number; failed: number }

export interface RepositoryDetails {
  name: string;
  /** What it is shown by (find repositories anywhere AC-FOLDER-02). */
  label?: string;
  /** The judged leaf it was added in, for an added repository. */
  addedInPhase?: string;
  worktree: string;
  branch: string;
  commitCount: number;
  latestCommit: string;
}

/**
 * What Documents found asks about a repository (find repositories anywhere AC-ASK-01, AC-ASK-02;
 * technical design, "Snapshot"). Folders are shown under `~/`.
 */
export interface QuestionView {
  kind: "where" | "which";
  /** The address path, as the plan writes it. */
  repository: string;
  label: string;
  searchedFrom: string;
  searchedTo?: string;
  checkouts: { folder: string; remote: string; pickable: boolean; remembered?: true }[];
  /** How many checkouts the search itself found. */
  found: number;
  /** Change, when the search found nothing: the remembered folder, already in the field. */
  field?: string;
  fieldError?: string;
}

/** One of the PRD's repositories, as Documents found and the settings list them (multi-repo AC-REPO-03, AC-PRS-04). */
export interface RepositoryRow {
  github?: string;
  /** Kiln's name for it: the key `bases` takes. */
  name: string;
  /** What it is shown by: its short name, or its address path while another of the PRD's repositories shares the short name (AC-FOLDER-02). */
  label: string;
  /** Its address path, as its origin spells it, or as the plan writes it while the row asks (AC-SEE-01). */
  addressPath: string;
  /** Its own checkout's folder; absent while the row asks. */
  checkoutFolder?: string;
  /** How its checkout was found, before Start only: `answer` offers Change (AC-ASK-05). */
  located?: "beside" | "search" | "answer";
  /** The row's question, while Kiln can't tell where its checkout is (AC-ASK-01). */
  question?: QuestionView;
  kind: RepositoryKind;
  /** The judged leaf it was added in, for an added repository. */
  addedInPhase?: string;
  baseBranch: string;
  /** Not started only: the base field's list, from its origin. */
  baseBranches?: string[];
  baseCheck?: "checking" | "ok" | "error";
  /** Shown under `~/`. */
  worktreePath: string;
  fixed: boolean;
  /** That row's base message. */
  fieldErrors: { baseBranch?: string };
}

/** A finished run's delivery as GitHub last showed it, the merge offer and the merge activity (Kiln After Delivery "Interfaces"). */
export interface AfterDeliveryView {
  pullRequests: Omit<import("./delivery-reading.js").PullRequestReading, "headSha">[];
  readError?: { at: string; problem: string };
  waiting: boolean;
  /** What the pull request card offers (AC-MERGE-07): the note beside Merge with {agent}, or the line saying why it is not offered. */
  offer: { kind: MergeOffer["kind"]; available: boolean; reason?: string; note?: string; line?: string };
  merge?: MergeView;
  /** What an offered merge would run on now: its first choice, its fallbacks and where each stands (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04). */
  mergeModel?: ModelView;
  /** The same for the push of the plan Continue makes first when the plan isn't pushed. */
  planPushModel?: ModelView;
  /** The latest push of the plan (Kiln After Delivery "Interfaces"). */
  planPush?: PlanPushView;
  /** What Kiln did with each repository's local base branch after the merge (AC-MERGE-09); only repositories with something to say. */
  baseBranches?: { repository: string; line: string; command?: string }[];
  /** Kiln's decision whether to merge by itself, with Auto merge when done on (AC-MERGE-11). */
  autoMerge?: import("./delivery-reading.js").AutoMergeDecision;
}
export interface PlanPushView {
  key: string;
  state: "running" | "unconfirmed" | "stopped" | "waiting" | "interrupted" | "accepting" | "done";
  /** Set with `unconfirmed` (Kiln Run It Again AC-LIVE-01). */
  unconfirmed?: UnconfirmedView;
  sessionId?: string;
  proposalId: string;
  /** Set with `interrupted` once the plan is pushed: what waits for Resume Kiln is the check for new phases after it (Kiln Run It Again AC-HOLD-03). */
  pushed?: true;
}
export interface MergeView {
  state: "running" | "unconfirmed" | "stopped" | "waiting" | "interrupted" | "done";
  /** Set with `unconfirmed` (Kiln Run It Again AC-LIVE-01). */
  unconfirmed?: UnconfirmedView;
  /** `auto`: Kiln started it, with Auto merge when done on (AC-MERGE-11). */
  via?: "browser" | "command_line" | "auto";
  sessionId?: string; startedAt?: string; doneAt?: string; summary?: string;
  /** The pull requests the press opened it for. */
  pullRequests: { repository: string; number: number }[];
  /** Where the session runs, as shown. */
  folder: string;
}

export interface RequirementsRow {
  details?: PhaseView["details"];
  outputLineCount?: number;
  key: string; title: string; skill?: string; otherSkills?: string[]; activityId?: string; state: "done" | "running" | "needs_you" | "waiting" | "next" | "planned";
  /** Kiln can't tell whether its session still runs (Kiln Run It Again AC-LIVE-01). */
  unconfirmed?: UnconfirmedView;
  /** On a `next` row whose last session was cut off, or was running when Kiln stopped. */
  interrupted?: true;
  startedAt?: string; pushedSha?: string; model?: ModelView;
  /** Why the stage last launched, or tried to launch, where it did (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04). */
  launchDecision?: LaunchDecisionView;
  /** Checks a stage marked complete met only through its waiver (Kiln Requirements Stages AC-STAGE-04, waivers AC-WAIVE-10). */
  waivedChecks?: number;
  /** When a done row's activity finished, for how long it took (AC-STAGE-03). */
  finishedAt?: string;
  addedByKiln?: "early" | "final"; noSession?: true; reaches?: string[];
  /** The stop this row is followed by (AC-PLAN-01). */
  stop?: "early" | "final";
  /** A choice saved for every PRD whose skill no stage in the plan runs, on a row the latest plan change brought in (AC-MODEL-04). */
  savedChoiceUnmatched?: { skill: string };
  /** Feedback applied after this row, with the commit that applied it (AC-TALK-04). */
  feedback?: { sentAt: string; appliedAt: string; commit: string }[];
}
/** One message of feedback as the screen shows it: waiting, sent, read or applied (AC-TALK-02). */
export interface FeedbackView { id: string; text: string; at: string; state: FeedbackMessage["state"]; readAt?: string; appliedAt?: string; appliedCommit?: string }
/** The plan read's state (AC-PLAN-03 to 05). */
export type RequirementsPlanView = ReturnType<Engine["planView"]>;
export interface RequirementsView {
  origin: RequirementsOrigin;
  /** Where a PRD started by hand stands, until its first report (AC-BEGIN-04). */
  standsAt?: string;
  /** Start from, for a PRD whose documents may be on a branch of its own (AC-BEGIN-08). */
  start?: { from: "new" | "existing"; branches: { name: string; available: boolean }[]; previewId: string; holds?: string; problem?: string };
  plan: RequirementsPlanView;
  /** What a plan change, or a report that moved past the plan, changed (AC-PLAN-06, AC-PLAN-07). */
  notice?: { at: string; methodUpdatedAt?: string; changes: string[] };
  beforePrd?: { skill: string; title: string };
  rows: RequirementsRow[];
  feedback: FeedbackView[];
  /** The draft's key statements, shown until the early review is ready (AC-NOTE-01, AC-NOTE-02). */
  draftNote?: { statements: string[]; leftOut: string[] };
  /** Whether Send feedback goes to a session as it runs, or waits for a fresh one. */
  feedbackTo?: "running_session" | "next_session";
  /** What feedback sent at a review changed, once Kiln carried on from it without stopping again (AC-EARLY-04). */
  whatChanged?: { kind: "early" | "final"; items: string[]; commit: string };
  /** While working in feedback sent at the final review: what Kiln will do once it's in (AC-FINAL-03). */
  afterFinalFeedback?: "review" | "build";
  /** Whether a technical design overview exists while working in final-review feedback. */
  afterFinalFeedbackHasOverview?: true;
  /** Whether starting the build after final-review feedback still needs refinement confirmation. */
  afterFinalFeedbackNeedsConfirmation?: true;
  review?: { kind: "early" | "final"; file: string; overviewFile?: string; readySince: string; resumeAvailable?: boolean; refreshedAt?: string; whatChanged?: { items: string[]; commit: string }; openAssumptions: number; resumeCommand?: string; /** The conversation `resumeCommand` reopens, so an offline `kiln handoff` can stand by the judgment it was offered under (AC-SPEND-04). */ resumeSessionId?: string; freshSessionCommand: string; terminalSpendingReason?: string };
  /** `routeHold`: why a build activity has no permitted route, which holds Start the build as it holds Start. */
  build?: { noPhasePlan?: true; checksFailed?: string[]; routeHold?: string; /** The hold waits on an account reading that failed: Check again beside Start takes it again (AC-ROUTE-05). */ routeRecheck?: true; /** Why Start the build after final-review feedback was refused (AC-FINAL-03). */ startRefusal?: string; refinementConfirmation: "needed" | "not_needed" };
}
export interface PhaseInProgressView {
  phaseId: string;
  /** The phase as launched, which an action on it is sent with; a phase its session split goes by its first part's `phaseId`. */
  key: string;
  /** `interrupted`: a conversation a restart left part-way, not picked up again yet. */
  state: "working" | "waiting" | "needs_you" | "interrupted";
  /** The state the header ranks it by: a Pause now hold reads pausing, then paused (AC-PAGE-03). */
  headerState: HeaderPhaseState;
  /** At Merge back: the other phases done since it started, whose work it brings in (AC-PAGE-02). */
  bringingIn?: string[];
  /** The one the snapshot's own `current`, `needsYou`, `waiting` and `liveControl` are about. */
  shown?: true;
  current?: Snapshot["current"];
  /** The last session's progress while the phase is interrupted or its launch is held. */
  steps?: StepView[];
  /** This phase's launch is waiting on the billing approval shown on the run's card. */
  launchHeldByBilling?: true;
  needsYou?: Snapshot["needsYou"];
  waiting?: Snapshot["waiting"];
  /** What keeps a waiting phase from resuming by itself: a billing approval, with the activity it is pending on, or the restart review. */
  resumeHeldBy?: { reason: "pause" } | { reason: "billing"; activityKey: string } | { reason: "restart" };
  liveControl?: Snapshot["liveControl"];
  workspace: { folder: string; branch: string };
  /** Covers this phase's own state: a change in another leaves it current. */
  controlToken: string;
  unsentReplies?: { id: string; text: string }[];
}
/** A stop of the whole run while phases hold their places: what Needs you shows of it, less what is one session's. */
export type RunStopView = Pick<NonNullable<Snapshot["needsYou"]>, typeof RUN_STOP_FIELDS[number]> & {
  /** What this stop is, as its card's heading says it: "The phase plan doesn't read", "Billing needs a decision" (AC-PAGE-01). */
  title: string;
  billingAgentId?: AgentId;
};
const RUN_STOP_FIELDS = ["phaseId", "kind", "stoppedAt", "checks", "counts", "checkedAt", "checkRun", "rowsAreCompletionChecks", "recheckRunsAll", "markComplete", "checking"] as const;
export interface Snapshot {
  /** The home screen this run follows: its address and name, and how many lines it has under Needs you and Working now (Kiln Home Status and Navigation AC-NAV-02, AC-NAV-03). Set by the local server. */
  home?: HomeView;
  requirements?: RequirementsView;
  /** The instruction Kiln can't tell the result of, while its card shows (Kiln Run It Again AC-HOLD-03). */
  heldInstruction?: HeldInstruction;
  /** Why Kiln takes no instruction until it is started again: a write of its journal, or of the record for an instruction, failed, and nothing is under way (Kiln Run It Again, "What is held"). */
  storageFault?: { reason: string };
  /** Set while the run couldn't be read again after Kiln stopped waiting for an instruction, in place of the restart review. */
  restartReviewCheckFailed?: { error: string; releasedReceiptId: string };
  /** Set exactly when `feature.state` is `folder_missing` (AC-GONE-02). */
  folderMissing?: FolderMissingSnapshot;
  /** The record's compatibility notices, one line each, shown on every screen (AC-AGENT-04). */
  compatibility?: string[];
  liveControl?: import("../live/target.js").LiveView;
  /** A finished run's delivery as GitHub last showed it (Kiln After Delivery "Interfaces"). */
  afterDelivery?: AfterDeliveryView;
  /** The agent the merge session runs on (AC-ROW-01): the one it started on, else the Pull request row's choice for this PRD (Kiln Preflight and Pull Request Models AC-SPLIT-01), which Merge with {agent} names before the press. */
  mergeAgent: string;
  /**
   * Exit Kiln in the header of every page (Kiln Home Status and Navigation AC-EXIT-01, AC-EXIT-08):
   * offered, or unavailable with why (on a run a live home started, the reason says to exit the home
   * screen, whose exit page `home.address` leads to); the modes that fit now; `waiting` after Exit
   * after the current step, until Keep Kiln open or the run ends; `doing`, while the run is working,
   * its own words and since when, as its status `line.doing` gives them; and the command that opens
   * the PRD again.
   */
  exit?: { available: boolean; reason?: string; command: string; modes: import("./engine.js").ExitMode[]; waiting?: true; working: boolean; doing?: { text: string; since?: string };
    /** While an exit hold is in place: its reason, given to every control whose own effect is launching a session or setting the run going (technical design, "Exit after the current step", Controls). */
    holds?: string };
  continuation?: { preparation?: ReturnType<Engine["preparationStatus"]>; acceptance?: ReturnType<Engine["continuationAcceptance"]>; executions?: Omit<import("./continuation-state.js").ExecutionSummary, "archiveId">[]; check?: import("./completed-plan-discovery.js").CompletedPlanCheck;
    /** Why the last press of Continue paused, while the offer that took its place shows (Kiln Pick Up Work Built by Hand AC-PICKUP-06). */
    paused?: import("./start-from.js").StartPause; handback?: import("./plan-reconciliation.js").HandbackNotice; planCheck?: { status: "failed"; attemptedAt: string; problem: string } };
  controlToken?: string;
  unsentReplies?: { id: string; text: string }[];
  /**
   * Each phase holding a place, in plan order, while more than one does, or while one does and the
   * whole run is stopped (Kiln Parallel Phases, "Snapshot"): the view the fields below give for one phase, each phase's own. Those fields stay
   * filled, with the phase `shown`.
   */
  inProgress?: PhaseInProgressView[];
  /** While the whole run is stopped and any phase holds a place: the run's own stop, then the billing hold. The fields below carry the first. */
  runStops?: RunStopView[];
  /** The header while phases run side by side (Kiln Parallel Phases AC-PAGE-03); absent when it is today's. */
  header?: HeaderView;
  /**
   * One entry per installed agent, plus one per needed agent that isn't installed (Kiln Phase Model
   * Tiers, "Snapshot"): models for every installed one; readiness, account and billing for each
   * needed one; the current activity's agent marked as in use.
   */
  agents: AgentView[];
  /**
   * One card for each account the run can be billed on (Kiln Home Status and Navigation AC-BILL-02,
   * AC-BILL-04, AC-BILL-06): how it is billed, Cursor CLI's usage, the billing at the agent's last
   * launch, the warning and acceptance for a route billed separately, and why Kiln can't use an
   * account. The page reads these and no longer reads `agents[].spendingRoutes`.
   */
  billingCards: BillingCard[];
  /** The Accounts card on a run's pages (Kiln Accounts and Usage, "Interfaces", Snapshot `accounts`): every signed-in account, tagged and ordered by its place in the run. */
  accounts: AccountsView;
  activities?: PhaseView[];
  /** A preflight the next Start, Continue or Resume would run, or one due and not yet allocated (build preflight "Interfaces"). */
  preflight?: { planned?: { before: string; model?: ModelView } };
  /** The audit loop settings, counts and, at a loop stop, its page (Kiln Audit Loop Limits). */
  auditLoops?: import("./loop-view.js").AuditLoopsView;
  /** The items for a person at a Needs you stop on an audit, and at the hold stop (Kiln Deliver When Audit Loops Run Out AC-ITEM-02). */
  items?: import("./engine.js").PersonItemView[];
  /**
   * On a finished run (AC-LEFT-02, AC-ITEM-03): each kind's loops used and limit in force, **For you**
   * in the order it is listed with each line word for word, and each pull request's address.
   */
  delivered?: { loops: import("../state/audit-loops.js").ClosingAudits; forYou: import("../audit/for-you.js").ForYou; pullRequests: { repository: string; number: number; url: string }[] };
  auditHistoryUnavailable?: boolean;
  developmentDelivery?: ReturnType<Engine["deliveryStatus"]>;
  feature: {
    name: string;
    repositoryName: string;
    /** The label the PRD's repository is shown by (find repositories anywhere AC-FOLDER-02). */
    repositoryLabel: string;
    /** More than one repository (multi-repo AC-SPACE-03): the screens then show them. */
    multiRepository: boolean;
    prdFolder: string;
    /**
     * What the header names until the PRD's folder exists (technical design, "Location label";
     * AC-BEGIN-07): the source material folder, or the initiative and planned PRD. Absent once
     * `prdDirectory` is set, when the header names `prdFolder`.
     */
    location?: { kind: "source_material"; folder: string } | { kind: "planned_prd"; initiative: string; prd: string };
    state: FeatureState;
    /** What the run itself is at while a held instruction or a storage fault has `state` read Needs you: the screen shown beneath its card (Kiln Run It Again, "Snapshot"). */
    underlyingState?: Exclude<FeatureState, "needs_you" | "folder_missing">;
    currentPhaseId?: string;
    phasesDone: number;
    phasesTotal: number;
    startedAt?: string;
    completedAt?: string;
    /** When a finished run last became complete, when an after-delivery activity closed after `completedAt`: Complete's span ends here (Kiln After Delivery AC-MERGE-05). */
    completeUntil?: string;
    timing?: Timing;
    /** When the PRD total starts, when it counts earlier executions too (time totals AC-TOTAL-02); otherwise `startedAt`. */
    timingSince?: string;
    stoppedAt?: string;
  };
  documents?: DocumentsFound & { starting?: true; startError?: string };
  /** Started PRDs only: present means the reset line shows (run restart "Availability"). */
  reset?: { available: boolean; reason?: string };
  estimates?: Record<ParallelMaximum, ParallelEstimate>;
  settings: {
    phasesRun?: PhasesRunView;
    developmentDeployments?: DevelopmentSettings;
    /** After Start: the settings' Allow early merges (Kiln Development Deployments AC-PERMIT-04). */
    earlyMerges?: EarlyMergesView;
    /** Auto merge when done (Kiln After Delivery AC-MERGE-10). */
    autoMerge?: AutoMergeView;
    /** The reason under Start while a repository row asks (find repositories anywhere "Asking Before Start"). */
    startBlockedBy?: string;
    /** After Start: the commit Kiln started from and what changed since Documents found was drawn (run restart AC-FROM-06). */
    startedFrom?: string;
    /** Models are chosen for each phase (Kiln Phase Model Tiers AC-KEEP-01): the phases carrying each tier, closed or not. */
    models: { tiers: { demanding: number; standard: number; mechanical: number; notRated: number };
      /** Why Start is unavailable for the models: an agent an activity needs isn't ready, or a choice can't be used (AC-AGENTS-01, AC-PICK-06). */
      problem?: string;
      /** Why the choices' billing holds Start, naming the account's card and what to do there (Kiln Home Status and Navigation AC-BILL-01); the engine's own reading, which Start refuses with. */
      spendingHold?: string;
      /** Whose settings are in force for this PRD: its own, or Model defaults (Kiln Model Modes, "Settings in Force"). */
      source: "defaults" | "prd";
      /** Which way of picking models is in force (AC-MODE-01). */
      mode: ModelMode;
      /** The one model: the one picked, else Kiln's for this computer; `problem` when it can't be used now. */
      oneModel: OneModelView;
      /**
       * When the fallback is used, as the settings in force say, and the warning for an agent only a
       * fallback names that isn't ready (AC-AGENTS-01). `enabled` is true unless the setting is
       * Never. The setting is in force only while `mode` is `recommended`. `thresholds` holds every
       * agent's threshold from the settings in force, Kiln's 95 for one they don't set (Kiln
       * Accounts and Usage, "Snapshot").
       */
      /** `antigravityInPlay`: the settings in force or this run's choices name Antigravity CLI, so its threshold counts toward the one `threshold` reported. */
      fallback: { use: FallbackUse; thresholds: Thresholds; enabled: boolean; antigravityInPlay?: true; warning?: { agent: string; agentId: AgentId; problem: string; remedy: string } };
      /** This PRD's Audits choice, which the delivery audit and the test audit run on (AC-OTHER-01, AC-ROW-01). */
      audits: AuditsChoiceView;
      /** Changes whenever the Model defaults file is written, so the Model defaults page reads it again. */
      revision: string };
    /**
     * Each implementation phase runs (Kiln Optional Implementation Steps, "Snapshot"): the three
     * optional steps, true for on, and the unfinished implementation phase Kiln has started, which
     * keeps the steps it started with.
     */
    steps: { deliverableReview: boolean; testHardening: boolean; refactorPass: boolean; underWay?: { id: string; title: string } };
    keepAwake: boolean;
    keepAwakeError?: string;
    /** Usage-limit recovery AC-AUTO-04. */
    resumeAfterUsageLimit: boolean;
    /** Wait for me at the early review (AC-EARLY-05), for a run with a requirements side. */
    waitAtEarlyReview?: { value: boolean; canChange: boolean };
    /** Shown under `~/`; only a multi-repository PRD's screens show it. */
    workspaceFolder: string;
    worktreePath: string;
    featureBranch: string;
    baseBranch: string;
    /** Not started only: the base field's list and whether the base check is running. */
    baseBranches?: string[];
    baseCheck?: "checking" | "ok" | "error";
    fixed: { workspaceFolder: boolean; featureBranch: boolean; worktreePath: boolean };
    fieldErrors: FieldErrors;
  };
  /** The PRD's repositories in list order: the PRD's repository, named, then added. */
  repositories: RepositoryRow[];
  phases: PhaseView[];
  /** Every saved waiver, oldest first (AC-WAIVE-08), for the tags and the delivery panel. */
  waivers?: WaiverView[];
  current?: SessionIdentityView & {
    deliveryActivity?: { label: string; repository?: string; environment?: string };
    phaseId: string;
    /** At Merge back: the other phases done since it started, whose work it brings in (Kiln Parallel Phases AC-PAGE-02). */
    bringingIn?: string[];
    /** A phase's tag (AC-PICK-02: the card shows its tier). */
    tier?: TierView;
    /** The choice the activity's row shows (AC-PICK-02). */
    choice?: import("./activity-models.js").ChoiceView;
    /** The launch decision its session was launched on (AC-FALLBACK-03). */
    fallback?: FallbackView;
    sessionId?: string;
    /** Where a phase built beside others works and the branch it is on; absent in the PRD's own (Kiln Parallel Phases AC-TREE-01). */
    worktreePath?: string;
    branch?: string;
    model: string;
    effort?: Effort;
    startedAt?: string;
    steps: StepView[];
    seenInSession?: { text: string; at: string };
    latestLine?: OutputLine;
    /** The phase's commits by repository, only those with commits, newest first. */
    repositories: RepositoryCommits[];
    reviewerWorking?: boolean;
    /** The tool call the running session has waited on longest (Kiln Phase Progress Steps AC-PROG-02); the view shows it after a minute. */
    runningToolCall?: { text: string; since: string };
    followUp?: boolean;
    /** Kiln can't tell whether its session still runs (Kiln Run It Again AC-LIVE-01): its card reads Checking session, with why, and nothing on it moves. */
    unconfirmed?: UnconfirmedView;
  };
  needsYou?: SessionIdentityView & {
    phaseId: string;
    kind: StopKind;
    /** Kiln's own step that stopped a requirements stage, which heads the page (Kiln Home Status and Navigation AC-WHY-01); never at a billing hold. */
    ownStep?: OwnStep;
    /** Each question the stop asks about where a repository is (find repositories anywhere AC-ASK-07); the plan stop's carry `phaseFile`. */
    locate?: (QuestionView & { phaseFile?: string })[];
    /** The workspace a phase built beside others keeps; `gone` names the repositories its branch is gone from (Kiln Parallel Phases AC-MERGE-03). */
    workspace?: { folder: string; branch: string; gone?: string[]; allGone?: true; closedOnOrigin?: boolean };
    stoppedAt: string;
    /** `stoppedAt` is the interrupted run's last output, since Kiln recorded no interruption time. */
    stoppedAtIsLastOutput?: true;
    /** A `not_resumable` stop left by the person's Resume, not by Kiln resuming an interruption (usage-limit recovery AC-RESUME-04). */
    pressedResume?: true;
    /** At a `not_resumable` stop, the session had ended by itself, at a usage limit for example: nothing interrupted it. */
    endedOnItsOwn?: true;
    finalMessage?: string;
    /** The actions Antigravity CLI asked permission for in this stop's session, which Kiln refused; never on a preflight's stop (Kiln Antigravity CLI AC-RUN-03). */
    refusedActions?: RefusedAction[];
    exitCode?: number;
    signal?: string;
    spawnError?: { code: string; message: string };
    lastSkill?: { name: string; at: string };
    lastLines?: OutputLine[];
    /** A hook, not Kiln's pause, ended the session; its last lines say which and why. */
    stoppedByHook?: true;
    /** The latest check run's rows, marked by the coverage rule (AC-WAIVE-10, AC-WAIVE-11). */
    checks: CheckResult[];
    /** Their counts, waived checks separately (AC-WAIVE-10). */
    counts?: CheckCounts;
    checkedAt?: string;
    /** The latest check run: `origin: stop` until the person checks again (AC-NEXT-02). */
    checkRun?: CheckRun;
    /** Set once a finished check since the stop ran the completion checks; until then the rows read Why Kiln stopped (AC-STOPCHECK-01, 03). */
    rowsAreCompletionChecks?: true;
    /** Check again at this stop runs the activity's completion checks (AC-STOPCHECK-02). */
    recheckRunsAll?: true;
    /** Whether Mark complete is offered, and what it would do (AC-WAIVE-02, AC-WAIVE-03). */
    markComplete?: MarkCompleteOffer;
    phaseRecovery?: PhaseRecoveryView;
    checking?: true;
    /** Resume, with its note, is offered (usage-limit recovery AC-RESUME-01). */
    resumeOffered: boolean;
    /** The activity hasn't started: Resume and a reply launch a new session on its current choice, not the same conversation (AC-PICK-07). */
    newSession?: true;
    resumeCommand?: string;
    /** Send in the reopened conversation before working, so older instructions receive current authority. */
    resumePrompt?: string;
    freshSessionPrompt: string;
    /** `cd <worktree>` then `claude`: how a fresh session starts when there is nothing to resume (UI-007). */
    freshSessionCommand: string;
    terminalSpendingReason?: string;
    /** A held launch whose Claude Code account Kiln couldn't check (`failed`, rechecked by itself) or couldn't recognize as one it can use (AC-ROUTE-05). */
    accountCheckFailed?: true;
    outputLineCount?: number;
    sessionEndedAt?: string;
    steps?: StepView[];
    /** The stopped session, for Full session output (AC-WATCH-06, AC-WATCH-10). */
    sessionId?: string;
    model?: string;
    effort?: Effort;
    /**
     * Where the stopped session's choice came from and where to change it (Kiln Phase Model Tiers
     * AC-PICK-06): Model defaults, a change for this PRD or the fallback, from its saved decision;
     * for a started activity, what it started on, with no place to change it.
     */
    choiceSource?: string;
    sessionStartedAt?: string;
    /** The phase's commits by repository, only those with commits, newest first. */
    repositories?: RepositoryCommits[];
    /**
     * @deprecated Retired legacy snapshot shape. New snapshots never expose it.
     */
    outside?: {
      changes: string[];
      missingTranscripts: string[];
      checkouts: string[];
      prompt?: string;
      confirmation: { offered: boolean; ticked: boolean };
      uncertainty?: { offered: boolean; ticked: boolean };
    };
    /** The interrupted run's timing, retained while independent recovery requirements are checked. */
    interrupted?: { at: string; atIsLastOutput: boolean };
    /** A stopped phase's case (run restart AC-CASE-01); absent on every other page, a held one included. */
    case?: "could_not_start" | "built_nothing" | "needs_input";
    /** The phase's work (AC-CASE-01); absent until the first read finishes. A held page whose conversation can't be reopened has it too. */
    work?: WorkRead;
    /** How long the latest conversation ran (AC-CASE-01's duration line). */
    conversationRanMs?: number;
    /** What Kiln found: the latest launch has a run and never began a conversation (AC-CASE-04). */
    launchFailure?: LaunchFailure;
    /** The earlier conversation's last message, shown after What Kiln found (AC-CASE-04). */
    conversationMessage?: { finalMessage?: string; lastLines?: OutputLine[]; endedAt: string };
    /** The phase built nothing and its checks haven't run since it stopped (AC-CASE-03). */
    nothingToCheck?: true;
    /** Whether the latest conversation can be reopened (AC-CARRY-01, AC-CARRY-02). */
    reopen?: ReopenCheck;
    /** Send reply & continue (AC-CARRY-05, AC-CARRY-06); `endsHold` on a held page. */
    carryOn?: { available: boolean; reason?: string; endsHold?: "takeover" | "message" };
    /** Start Phase N again (AC-CASE-02). */
    startAgain?: { available: boolean; reason?: string };
    /** A delivery audit or test audit that ended before its work was resolved, or never began: its page's own facts (Kiln Run It Again AC-PAGE-01 to 06). */
    audit?: StoppedAuditView;
    /** Bring the branch up to date first (run restart AC-CURRENT-01): read with work; absent until the first read finishes, when it fails, or when nothing qualifies. */
    catchUp?: CatchUpOffer;
    /** The stopped session hit a usage limit (usage-limit recovery AC-LIMIT-01 to 03); `refusedAgainAt` when Kiln's own resume was refused again (AC-AUTO-05). */
    limit?: LimitView & { refusedAgainAt?: string };
    /**
     * Only Kiln's record stops a finished phase (AC-WAIVE-02 in Kiln Completion Waivers): a Kiln session finished it,
     * the phase's own or, `finishedBy`, a split ancestor's that built it, and its one failing item is the assessment.
     */
    bookkeeping?: { finishedBy: string };
    /** The stopped phase's `**Attended:**` text (build preflight AC-ATTEND-03): the planned-as-needing-you card. */
    attended?: string;
    /** A preflight stop's headline, its items in the session's order and the activity it came before (build preflight "Display Contract"). */
    preflight?: { headline: string; items: string[]; nextActivity: { kind: "phase" | "audit" | "final_delivery"; key?: string; title: string }; line: string };
  };
  /**
   * Waiting for usage (usage-limit recovery AC-LIMIT-04): the limit, how the session ended
   * (AC-STOP-02) and Full session output's fields; `checking` while Resume now or the end of the
   * wait holds the lock.
   */
  waiting?: SessionIdentityView & {
    phaseId: string;
    /** The activity hasn't started: the end of the wait launches a new session on its current choice (AC-PICK-07). */
    newSession?: true;
    since: string;
    limit: LimitView;
    sessionId: string;
    stoppedAt: string;
    finalMessage?: string;
    exitCode?: number;
    signal?: string;
    lastSkill?: { name: string; at: string };
    lastLines?: OutputLine[];
    outputLineCount?: number;
    checking?: true;
    model: string;
    effort?: Effort;
    sessionStartedAt?: string;
    sessionEndedAt?: string;
    steps?: StepView[];
    /** The phase's commits by repository, read from Git when the wait started. */
    repositories: RepositoryCommits[];
  };
  pause: {
    pending: boolean; active: boolean;
    /** While more than one phase holds a place, the After choice's label: "Pause after these phases" (Kiln Parallel Phases AC-STOP-02). */
    afterLabel?: string;
    /** On the run's Pause card: whether its After choice, or that choice's Cancel while one is requested, is offered now, and why not. */
    after?: { available: boolean; reason?: string };
    /** In a parallel run, Pause now on the run's page is the run's: offered with the live targets it would hold. */
    runOffer?: { available: boolean; reason?: string; targets: import("../live/target.js").LiveTarget[] };
    /** The run's Pause now, while it stands. */
    run?: import("../live/pause-now.js").RunPauseView;
  };
  restartReview?: import("./engine.js").ReviewedActivity & { /** Everything one Resume Kiln acts on, first things first, when phases can run side by side. */ phases?: import("./engine.js").ReviewedActivity[] };
  /** Each stopped, waiting or held activity whose Resume reopens its saved conversation, and whether that conversation's billing permits it (Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-04). */
  resumes?: { activityKey: string; billingPermits: boolean }[];
  /** Every pull request, in list order, once the PRD is complete (multi-repo AC-PRS-03). */
  pullRequests?: (PullRequestFacts & { label?: string })[];
  mergedBranches?: MergedBranchFacts[];
  deliveryHistory?: DeliveryHistory;
  deliveryHistoryPending?: boolean;
  deliveryHistoryError?: string;
}

/**
 * Builds the snapshot from the engine's state now.
 *
 *   const snapshot = buildSnapshot(engine, documentsFound);
 *   snapshot.feature.state  // "implementing"
 */
export interface SnapshotReads {
  /** Inspection publishes saved attempt times directly and avoids aggregate browser timing. */
  includeTiming?: boolean;
  auditStore?: Pick<AuditStore, "read">;
  output?: (session: SessionRecord) => OutputLine[];
}
const REFUSAL_CODES = new Set(["malformed_request", "outside_execution", "report_too_large", "stale_revision", "wrong_activity", "busy", "result_conflict", "invalid_report", "stale_snapshot", "inconsistent_plan", "missing_evidence", "evidence_unavailable"]);
/** A stop saved before refusals were titled by their condition still shows the condition, not the code. */
function auditCheckTitle(key: string, check: CheckResult): CheckResult {
  return key.startsWith("audit-") && REFUSAL_CODES.has(check.name) ? { ...check, name: RESULT_CHECK } : check;
}

export function requirementsView(engine: Engine): RequirementsView {
  const state = engine.record.requirements!;
  // A finished feedback session is no row of its own: what it applied is listed on the row before it (AC-TALK-04).
  const shownStage = (stage: (typeof state.stages)[number]) => !stage.pushedSha || stage.task === "review" || stage.task === "stage" && stage.ran.length > 0;
  const plan = engine.requirementsPlan;
  // Remembered skills no stage in the plan runs: a row the latest plan change brought in that runs on its default says so (AC-MODEL-04).
  const defaults = plan ? readModelDefaults(engine.modelDefaultsFile) : undefined;
  const unmatched = plan && defaults?.ok ? Object.keys(defaults.defaults.skills).filter(skill => skill !== plan.reviewSkill.skill && !plan.stages.some(stage => stage.skill === skill)) : [];
  const unmatchedOn = (stageKey: string, model: ModelView) => unmatched.length && (state.notice?.added ?? state.firstPlanAdded)?.includes(stageKey) && model.from === "model_defaults" ? { savedChoiceUnmatched: { skill: unmatched.join(", ") } } : {};
  const rows: RequirementsRow[] = state.stages.filter(shownStage).map(stage => {
    const key = `req-${stage.activityId}`;
    const facts = engine.record.phases[key];
    // A review stage names the plan's review skill until it runs, so its Change offers to remember it (AC-MODEL-03).
    const ran = stage.ran[0] ?? stage.expected;
    const skill = ran ?? (stage.task === "review" && plan ? plan.reviewSkill : undefined);
    const current = engine.current?.phaseKey === key;
    const model = engine.activityModel(key, { finished: !!stage.pushedSha, liveSession: current ? engine.current!.session : undefined, current });
    // Kiln's own review rows keep Kiln's names for them, before and after they run, whatever the review skill calls itself.
    const title = stage.key === "kiln:early" ? "Early stakeholder review" : stage.key === "kiln:final" ? "Final stakeholder review" : ran?.title ?? (stage.task === "feedback" ? "Applying your feedback" : "Next stage");
    const standing: Pick<RequirementsRow, "state"> = stage.pushedSha ? { state: "done" } : begunState(engine, key, "running");
    // Its live or stopped page tells a stage's session. Finished, or begun and waiting to go on, only its row does (Kiln Run It Again AC-RETRY-02).
    const session = standing.state === "done" || standing.state === "next" ? engine.latestSession(key) : undefined;
    const details = session && sessionDetails(engine, key, session);
    return { key: stage.key, activityId: stage.activityId, title,
      ...(session && details?.earlierLaunches ? { outputLineCount: engine.outputLines(session).length,
        details: { ...details, from: stage.startedAt, ...optional("to", facts?.doneAt ?? session.runs.at(-1)?.endedAt), model: session.modelDisplayName, ...optional("effort", session.effort), worktree: displayPath(engine.workingDirectoryOf(session)), branch: engine.record.settings.featureBranch, sessionId: session.sessionId } } : {}), ...(stage.ran.length > 1 ? { otherSkills: stage.ran.slice(1).map(skill => skill.title) } : {}), ...(skill ? { skill: skill.skill } : {}),
      reaches: stage.reaches, ...(stage.key === "kiln:early" ? { addedByKiln: "early" as const } : stage.key === "kiln:final" ? { addedByKiln: "final" as const } : {}),
      ...(stage.task === "review" && stage.pushedSha && !facts?.sessionIds.length ? { noSession: true as const } : {}),
      ...standing,
      startedAt: stage.startedAt, ...(stage.pushedSha ? { pushedSha: stage.pushedSha } : {}), ...(stage.pushedSha && facts?.doneAt ? { finishedAt: facts.doneAt } : {}),
      ...(stage.pushedSha && facts?.waiverId ? optional("waivedChecks", waivedFacts(engine, key, true).waivedChecks) : {}),
      ...(stage.pushedSha ? {} : unmatchedOn(stage.key, model)), model,
      // Finished, stopped, waiting, held or interrupted, a stage tells the decision it launched or tried to launch on (AC-ROUTE-04).
      ...optional("launchDecision", engine.detailsLaunchRoute(key)) };
  });
  for (const row of rows) if (row.activityId && row.state !== "done" && row.model) Object.assign(row.model, engine.modelControls(`req-${row.activityId}`, row.title, row.model));
  // The stage that has begun and isn't finished, whether or not anything runs for it now.
  const active = rows.find(row => row.state !== "done");
  // Before Start, a record naming a PRD directory will stand unknown: the plan is headed by where it stands, every entry from the first (technical design, "Rows").
  const willBeUnknown = engine.record.startedAt === undefined && !!engine.record.prdDirectory;
  if (engine.reviewStop !== "final") {
    const unknown = !!state.standing && "unknown" in state.standing || !!state.cursorLost || willBeUnknown;
    const nextRow = (key: string, title: string, skill: string | undefined, modelKey: string): RequirementsRow => {
      const model = engine.activityModel(modelKey, { finished: false });
      return { key, title, ...(skill ? { skill } : {}), state: "next", model: { ...model, ...engine.modelControls(modelKey, title, model) } };
    };
    if (plan) {
      // The plan's entries from the cursor, with Kiln's review rows (technical design, "Rows").
      if (!active && unknown) rows.push(nextRow("kiln:next", "Next stage", undefined, "req-next"));
      const currentKey = active && state.stages.find(stage => stage.activityId === active.activityId)?.key;
      // The current row is the one a stop follows when its plan entry is the first to reach it.
      const entryKeys = planKeys(plan.stages);
      if (active && currentKey) for (const [kind, milestone] of [["early", "prd_refined"], ["final", "requirements_finished"]] as const) {
        const first = plan.stages.findIndex(stage => stage.reaches.includes(milestone));
        if (first >= 0 && entryKeys[first] === currentKey && !(kind === "early" && state.earlyReviewHeld)) active.stop = kind;
      }
      for (const row of planRows(plan, state, { ...(currentKey ? { currentKey } : {}), next: !active && !unknown, ...(willBeUnknown ? { fromStart: true } : {}) })) {
        const modelKey = `req-row:${row.key}`;
        const model = engine.activityModel(modelKey, { finished: false });
        rows.push({ key: row.key, title: row.title, skill: row.skill, reaches: row.reaches, state: row.state, ...(row.addedByKiln ? { addedByKiln: row.addedByKiln } : {}), ...(row.stop ? { stop: row.stop } : {}),
          ...unmatchedOn(row.key, model),
          model: { ...model, ...engine.modelControls(modelKey, row.title, model) } });
      }
    } else if (!active) {
      // A stop's review the driver runs next shows under the key its launch takes, with the skill the report put next (AC-MODEL-01, AC-MODEL-03).
      const review = engine.noPlanReview();
      if (review) rows.push(nextRow(review.key, review.title, review.skill, `${PLANNED_STAGE_PREFIX}${review.key}`));
      else {
        // The row the latest report names resolves under its own stage key, as its launch and its Change do (AC-MODEL-01).
        const next = expectedStage(state);
        const key = next ? nextStageKey(state, next.skill) : "kiln:next";
        rows.push(nextRow(key, next?.title ?? "Next stage", next?.skill, next ? `${PLANNED_STAGE_PREFIX}${key}` : "req-next"));
      }
    }
  }
  // Each stop is marked on the row before its review row: Kiln's, or the method's own review entry that makes the stop's review (AC-PLAN-01).
  const reviewKinds = new Map((["early", "final"] as const).map(kind => [engine.reviewRowKey(kind), kind]));
  rows.forEach((row, i) => { const kind = row.addedByKiln ?? (row.key === "kiln:early" ? "early" : row.key === "kiln:final" ? "final" : reviewKinds.get(row.key)); if (kind && i > 0) rows[i - 1]!.stop ??= kind; });
  // Feedback applied after a row is listed on that row, or on the latest done row when the session that applied it ran nothing (AC-TALK-04).
  const shown = state.stages.filter(shownStage);
  for (const message of state.feedback) {
    if (message.state !== "applied" || !message.appliedAt || !message.appliedCommit) continue;
    const by = state.stages.findIndex(stage => stage.activityId === message.appliedBy);
    // Feedback applied before any shown row, such as feedback sent before the first stage launched, is listed on the first row after it.
    const host = state.stages.slice(0, by < 0 ? state.stages.length : by + 1).findLast(stage => stage.pushedSha && shown.includes(stage)) ?? state.stages.slice(by + 1).find(stage => shown.includes(stage));
    const row = host ? rows.find(one => one.activityId === host.activityId) : rows[0];
    if (row) (row.feedback ??= []).push({ sentAt: message.at, appliedAt: message.appliedAt, commit: message.appliedCommit });
  }
  rows.push({ key: "build", title: "Build", state: "planned" });
  const view: RequirementsView = { origin: engine.record.origin!, plan: engine.planView(), ...(state.notice ? { notice: { at: state.notice.at, ...(state.notice.methodUpdatedAt ? { methodUpdatedAt: state.notice.methodUpdatedAt } : {}), changes: state.notice.changes } } : {}), rows,
    feedback: state.feedback.map(m => ({ id: m.id, text: m.text, at: m.at, state: m.state, ...(m.readAt ? { readAt: m.readAt } : {}), ...(m.appliedAt ? { appliedAt: m.appliedAt } : {}), ...(m.appliedCommit ? { appliedCommit: m.appliedCommit } : {}) })),
    ...(state.draftNote && !state.review ? { draftNote: state.draftNote } : {}),
    ...(state.standsAt ? { standsAt: state.standsAt } : {}),
    ...(willBeUnknown && engine.startPreview ? { start: requirementsStart(engine, engine.startPreview) } : {}),
    ...(engine.record.startedAt !== undefined && state.phase === "stages" ? { feedbackTo: engine.feedbackGoesLive() ? "running_session" as const : "next_session" as const } : {}),
    ...(state.phase === "stages" && state.afterFinalFeedback ? { afterFinalFeedback: state.afterFinalFeedback, ...(engine.record.prdDirectory && existsSync(join(engine.worktreePath, overviewFile(engine.record.prdDirectory))) ? { afterFinalFeedbackHasOverview: true as const } : {}), ...(engine.needsRefinementConfirmation && !state.afterFinalFeedbackConfirmed ? { afterFinalFeedbackNeedsConfirmation: true as const } : {}) } : {}) };
  const last = state.stages.at(-1);
  if (last?.report?.next?.kind === "before_prd" && engine.record.phases[`req-${last.activityId}`]?.stop) view.beforePrd = last.report.next;
  const review = state.review;
  if (review?.feedbackSentAt && !engine.reviewStop) {
    // Only the round sent at the review: feedback sessions before the next stage session, not feedback sent later while the stages run.
    const sent = review.feedbackSentAt;
    const nextStage = state.stages.find(stage => stage.task !== "feedback" && stage.startedAt >= sent);
    const applied = state.stages.filter(stage => stage.task === "feedback" && stage.pushedSha && stage.startedAt >= sent && (!nextStage || stage.startedAt <= nextStage.startedAt));
    if (applied.length) view.whatChanged = { kind: review.kind, items: applied.flatMap(stage => stage.report?.changes ?? []), commit: applied.at(-1)!.pushedSha! };
  }
  if (review && engine.reviewStop) {
    const dir = engine.record.prdDirectory!;
    const file = ["assumptions.md", `${dir.split("/").at(-1)}-assumptions.md`].map(name => join(engine.worktreePath, dir, name)).find(file => existsSync(file));
    const handBack = engine.reviewHandBack();
    const latest = handBack?.key;
    const session = handBack?.session;
    const agent = session?.agentId ?? "claude_code";
    const cwd = session && session.workingDirectory || engine.worktreePath;
    // The final review links the technical design overview beside the review, when one is there (AC-FINAL-02).
    const overview = review.kind === "final" ? overviewFile(dir) : undefined;
    const model = session?.cursor?.launchSpec ?? session?.model ?? "";
    // A fresh session is judged as a new launch on the conversation's agent and model: when its billing can't launch, the page gives the reason, not a command that would bill a separate route (AC-SPEND-04).
    const freshBilling = engine.billing.forTarget(engine.billingTarget(agent, model));
    const freshPermitted = freshBilling.canLaunch && (agent !== "codex" || reviewedCodexHome(engine.record.billing, freshBilling.next, engine.environment));
    const terminalSpendingReason = freshPermitted ? undefined : freshBilling.next?.readinessError ?? engine.billingRemedy(freshBilling.next, "before opening a terminal session");
    view.review = { kind: review.kind, file: review.file, ...(overview && existsSync(join(engine.worktreePath, overview)) ? { overviewFile: overview } : {}), readySince: review.readySince, ...(review.refreshedAt ? { refreshedAt: review.refreshedAt } : {}), ...(review.whatChanged ? { whatChanged: review.whatChanged } : {}), openAssumptions: file ? countAssumptions(readFileSync(file, "utf8")).notYetConfirmed : 0,
      freshSessionCommand: terminalSpendingReason ? "" : agent === "cursor" ? cursorCommand(cwd, model) : agent === "codex" ? codexCommand(cwd) : agent === "antigravity" ? antigravityCommand(cwd) : claudeCommand(cwd),
      ...optional("terminalSpendingReason", terminalSpendingReason),
      // The terminal hand-back is judged as a stopped phase's is: a separate API route now in effect or a sign-out withholds it, a failed optional account reading doesn't (AC-SPEND-04).
      ...(latest && session && engine.reopenCheck(latest).state === "available" && resumeBillingPermits(engine, session) ? { resumeCommand: session.cursor ? cursorCommand(cwd, session.cursor.launchSpec, session) : agent === "codex" ? codexResumeCommand(cwd, session) : resumeCommand(cwd, session.sessionId), resumeSessionId: session.sessionId } : {}) };
    if (review.kind === "final") {
      const plan = engine.requirementsBuildPlan;
      const failures = [...new Set([...(plan && !plan.ok ? [plan.problem] : []), ...engine.finalStartProblems])];
      // The build's activities need a permitted route before Start the build, as at Start (AC-ROUTE-05, AC-SPEND-02).
      const routeHold = engine.buildRouteHold();
      view.build = { ...(failures.length ? { checksFailed: failures } : {}), ...optional("routeHold", routeHold), ...(routeHold && engine.buildRouteRecheck() ? { routeRecheck: true as const } : {}), ...optional("startRefusal", state.finalBuildRefusal), refinementConfirmation: engine.needsRefinementConfirmation ? "needed" : "not_needed", ...(plan && !plan.ok ? { ...(plan.problem.startsWith("No phase documents") ? { noPhasePlan: true } : {}) } : {}) };
    }
  }
  return view;
}

/** Start from for a PRD started by hand: the branch list, and which branch holds its documents (AC-BEGIN-08). */
function requirementsStart(engine: Engine, preview: StartPreview): NonNullable<RequirementsView["start"]> {
  const holds = engine.record.requirements?.holdingBranch;
  return { from: preview.from, previewId: preview.previewId, branches: (engine.branchChoices ?? []).map(({ name, available }) => ({ name, available })),
    ...(holds ? { holds } : {}), ...(preview.fieldError ? { problem: preview.fieldError } : {}) };
}

export function buildSnapshot(engine: Engine, documents?: DocumentsFound, reads: SnapshotReads = {}): Snapshot {
  return engine.withSnapshotSettings(() => snapshotFromSettings(engine, documents, reads));
}

function snapshotFromSettings(engine: Engine, documents: DocumentsFound | undefined, reads: SnapshotReads): Snapshot {
  const includeTiming = reads.includeTiming !== false;
  const { record } = engine;
  const plan = engine.reviewStop === "final" ? engine.shownPlan : record.plan ?? [];
  const leaves = recordedLeaves(plan);
  const folderMissing = engine.isUnderway && !engine.currentlyComplete ? engine.folderMissing : undefined;
  // While the run couldn't be read again, what it was stopped on is as old as the failed reading: only a live session is shown (Kiln Run It Again, "Stop waiting and check the run").
  const checkFailed = engine.isUnderway && !folderMissing ? engine.reviewCheckFailed : undefined;
  const stoppedKey = checkFailed ? undefined : engine.stoppedPhaseKey();
  const waitingKey = checkFailed ? undefined : engine.waitingPhaseKey();
  const state: FeatureState = !engine.isUnderway
    ? "not_started"
    : folderMissing
      ? "folder_missing"
      : checkFailed
      ? engine.workingSessions ? "implementing" : "paused"
      // A merge activity held at the restart review shows the finished page, waiting or not (Kiln After Delivery, "Ctrl+C and restart").
      : engine.currentlyComplete || engine.finished && openAfterDeliveryKey(record) !== undefined && stoppedKey === undefined && (waitingKey === undefined || engine.restartReview?.activityKey === openAfterDeliveryKey(record)) && !record.billing?.hold
      ? "complete"
      : stoppedKey !== undefined
        ? "needs_you"
        : engine.restartReview
          ? "paused"
          : waitingKey !== undefined
          ? "waiting"
          : record.pause.activeSince !== undefined
          ? "paused"
          : engine.reviewStop === "early" ? "early_review" : engine.reviewStop === "final" ? "final_review" : "implementing";

  // While a folder is missing no phase state is current: earlier results are history only (AC-GONE-02).
  const needsYou = stoppedKey === undefined || folderMissing ? undefined : needsYouView(engine, stoppedKey);
  const waiting = state === "waiting" ? waitingView(engine, waitingKey!) : undefined;
  const current = state === "implementing" && engine.current && engine.underWay(engine.current.phaseKey) ? withBringingIn(engine, currentView(engine, reads)) : undefined;
  const settings = record.settings;

  const views = state === "final_review" && !plan.length ? [] : phaseViews(engine, state, includeTiming);
  const schedule = folderMissing ? undefined : engine.scheduleView();
  if (schedule) withScheduleLines(engine, views, schedule);
  const header = folderMissing || !schedule && !engine.severalInProgress ? undefined : headerView(engine, plan, schedule);
  const cards = billingCards(engine);
  const snapshot: Snapshot = {
    ...(record.continuation || record.completedPlanCheck || record.planReconciliation?.handback || record.planReconciliation?.check?.status === "failed" ? { continuation: {
      ...(record.preparation ? { preparation: engine.preparationStatus(record.executionId, record.preparation.phaseId) } : {}),
      ...(record.continuation ? { acceptance: engine.continuationAcceptance(), executions: record.continuation.executions.slice(-100).reverse().map(({ archiveId: _archiveId, ...row }) => { void _archiveId; return labelledExecution(engine, row); }) } : {}),
      ...(record.completedPlanCheck ? { check: labelledPlanCheck(engine, record.completedPlanCheck) } : {}),
      ...(record.completedAt ? optional("paused", engine.continuationPause) : {}),
      ...(record.planReconciliation?.handback ? { handback: record.planReconciliation.handback } : {}),
      // An in-progress plan's "Plan needs reconciliation" notice is never rendered on a finished run (Kiln After Delivery AC-BACK-01).
      ...(record.planReconciliation?.check?.status === "failed" && !record.completedAt ? { planCheck: { status: "failed" as const, attemptedAt: record.planReconciliation.check.attemptedAt, problem: record.planReconciliation.check.problem! } } : {}),
    } } : {}),
    ...(record.completedAt && record.afterDelivery ? { afterDelivery: afterDeliveryView(engine) } : {}),
    mergeAgent: AGENT_NAMES[engine.forecastAgent(MERGE_KEY)],
    // Exit Kiln is in the header of every page (Kiln Home Status and Navigation AC-EXIT-01); the local server adds what the run is doing.
    exit: { ...engine.exitView(), command: engine.reopenCommand, ...optional("holds", engine.exitHoldReason) },
    activities: withPlannedRows(engine, state, activityViews(engine, state, views, includeTiming, reads.auditStore)),
    ...(engine.requirementsOpen ? { requirements: requirementsView(engine), ...requirementsPreflight(engine, leaves) } : preflightPlanned(engine, state, documents)),
    auditLoops: auditLoopsView(engine),
    ...personItemFields(engine, reads.auditStore),
    ...(record.completionAudits?.policy === "legacy_complete" ? { auditHistoryUnavailable: true } : {}),
    feature: {
      name: engine.paths.featureName,
      repositoryName: engine.paths.repositoryName,
      repositoryLabel: engine.labelOf(engine.paths.repositoryName),
      multiRepository: engine.multiRepository,
      prdFolder: `${engine.paths.prdDirectoryFromRoot}/`,
      ...optional("location", locationLabel(record)),
      state,
      phasesDone: deliveryEnabled(record) ? views.filter(phase => phase.id !== PR_PHASE_KEY && !isAfterDeliveryKey(phase.id) && phase.state === "done").length : leaves.filter((leaf) => effectiveRecordedClosed(record, leaf)).length,
      phasesTotal: leaves.length,
      ...optional("currentPhaseId", needsYou?.phaseId ?? waiting?.phaseId ?? current?.phaseId),
      ...optional("startedAt", record.startedAt),
      ...optional("completedAt", record.completedAt),
      // Delivery, or an open after-delivery activity, can reopen a completed PRD and leave completedAt set; its totals keep
      // counting until it is complete again, and then end when it last became complete (time totals AC-TOTAL-03, Kiln After Delivery AC-MERGE-05).
      ...(includeTiming ? prdTimingFields(prdTiming(engine, timingFor(engine, Object.keys(record.phases), record.startedAt, completeUntil(engine))), record.startedAt) : {}),
      ...optional("completeUntil", completeUntil(engine) !== record.completedAt ? completeUntil(engine) : undefined),
      ...optional("stoppedAt", needsYou?.stoppedAt),
    },
    ...optional("liveControl", engine.liveView()),
    ...(engine.record.compatibility?.length ? { compatibility: noticeLines(engine.record) } : {}),
    ...(stoppedKey !== undefined || deliveryEnabled(record) ? { developmentDelivery: engine.deliveryStatus() } : {}),
    ...(state === "not_started" || state === "final_review" || !engine.requirementsOpen && state !== "folder_missing" && state !== "complete" ? { estimates: engine.parallelEstimates() } : {}),
    settings: {
      phasesRun: phasesRunOf(settings.phasesRun),
      ...optional("developmentDeployments", settings.developmentDeployments),
      ...optional("earlyMerges", earlyMergesView(engine)),
      autoMerge: autoMergeView(engine),
      ...(state === "not_started" ? optional("startBlockedBy", engine.startBlockedBy) : {}),
      ...(record.startedAt !== undefined ? optional("startedFrom", record.startedFrom) : {}),
      models: { tiers: tierCounts(engine), ...(state === "not_started" ? optional("problem", engine.modelsProblem) : {}), ...(state === "not_started" || state === "folder_missing" ? optional("spendingHold", engine.spendingHold()) : {}), ...settingsInForceView(engine), audits: auditsChoice(engine), revision: settingsRevision(engine.settingsPaths) },
      // Each implementation phase runs: the three optional steps, true for on, and the phase under way, which keeps the steps it started with (AC-STEPS-01, AC-STEPS-05).
      steps: { ...stepsView(settings), ...optional("underWay", engine.phaseUnderWay()) },
      keepAwake: settings.keepAwake,
      ...optional("keepAwakeError", engine.keepAwakeError),
      resumeAfterUsageLimit: settings.resumeAfterUsageLimit,
      ...optional("waitAtEarlyReview", engine.waitAtEarlyReviewSetting()),
      workspaceFolder: displayPath(expandHome(settings.workspaceFolder)),
      worktreePath: displayPath(engine.worktreePath),
      featureBranch: settings.featureBranch,
      baseBranch: settings.baseBranch,
      ...(state === "not_started" ? { ...optional("baseBranches", engine.baseBranches), ...optional("baseCheck", engine.baseCheck) } : {}),
      fixed: {
        workspaceFolder: engine.isUnderway || engine.workspaceFixed || !engine.multiRepository,
        featureBranch: engine.isUnderway || engine.workspaceFixed,
        worktreePath: engine.isUnderway || engine.workspaceFixed,
      },
      fieldErrors: engine.currentFieldErrors,
    },
    repositories: repositoryRows(engine, state),
    phases: views,
    ...(record.waivers?.length ? { waivers: record.waivers.map(waiver => waiverView(engine, waiver)) } : {}),
    ...optional("restartReview", engine.restartReview),
    ...optional("restartReviewCheckFailed", checkFailed),
    ...optional("heldInstruction", engine.heldInstruction),
    ...optional("storageFault", engine.storageFault),
    ...optional("resumes", resumesView(engine, [stoppedKey, waitingKey, engine.restartReview?.activityKey, ...(engine.restartReview?.phases ?? []).map(one => one.activityKey), ...Object.keys(record.liveControl?.holds ?? {})])),
    pause: pauseView(engine),
    agents: agentViews(engine, needsYou?.phaseId ?? waiting?.phaseId ?? current?.phaseId),
    billingCards: cards,
    accounts: accountsView(engine, needsYou?.phaseId ?? waiting?.phaseId ?? current?.phaseId, state === "paused", cards),
    ...optional("pullRequests", record.pullRequests?.map((pull) => ({ ...pull, label: engine.labelOf(pull.repository) }))),
    ...optional("mergedBranches", record.mergedBranches),
    ...optional("deliveryHistory", record.deliveryHistory),
    deliveryHistoryPending: engine.deliveryHistoryPending,
    ...optional("deliveryHistoryError", engine.deliveryHistoryError),
    ...optional("current", current),
    ...optional("needsYou", needsYou),
    ...optional("waiting", waiting),
    ...(folderMissing ? {} : optional("inProgress", phasesInProgress(engine, reads, needsYou?.phaseId ?? waiting?.phaseId ?? current?.phaseId))),
    ...(folderMissing ? {} : optional("runStops", runStops(engine))),
    ...optional("header", header),
    ...(folderMissing ? { folderMissing: folderMissingSnapshot(folderMissing, engine) } : {}),
    // Every screen of a started PRD ends with the reset line (run restart AC-RESET-01).
    ...(record.startedAt !== undefined ? { reset: engine.resetControl() } : {}),
  };
  if (state === "final_review" && engine.finalStartReport && record.prdDirectory) {
    snapshot.documents = startCheckDocuments(join(engine.worktreePath, record.prdDirectory), engine.paths.folderName,
      engine.finalStartReport, engine.labelOf(engine.paths.repositoryName), record.prdDirectory, false);
  }
  if (state === "not_started" && documents) {
    const preview = engine.startPreview;
    // With an existing branch, What Kiln found is read from Git at the start commit (run restart AC-FROM-02).
    const fromGit = preview?.from === "existing" && preview.documents && preview.plan && preview.plan.problems.length === 0 ? gitDocumentsFound(preview, engine) : undefined;
    // A start check that failed on a page a reset built stays named, and holds Start, whichever documents show (AC-RESET-04).
    // On a page a reset built, its start checks decide the check rows: committed documents it didn't find aren't shown as passed.
    const cleanRow = (name: string) => name === DOCUMENTS_COMMITTED;
    const resetRows = engine.resetStart ? (fromGit?.checks ?? []).filter(check => !cleanRow(check.name) || documents.checks.some(row => row.passed && row.name === check.name)) : fromGit?.checks;
    const found = fromGit ? { ...fromGit, checks: [...resetRows!, ...documents.checks.filter(check => !check.passed)], ...(documents.checksFailed ? { checksFailed: true as const } : {}) } : documents;
    // The page says where the plan was read only over documents read there (AC-FROM-02): the start commit's, or a base the checkout matches.
    const readAtStart = preview?.from === "existing" ? fromGit !== undefined : preview !== undefined && engine.baseDocumentsMatched === preview.previewId;
    const checked = withRepositoriesCheck(found, engine);
    // Each leaf Kiln will start says what it will skip; a closed one finished in an earlier execution what it skipped (AC-SHOW-03).
    const withModels = checked.plan ? { ...checked, plan: { ...checked.plan, phases: checked.plan.phases.map(phase => phase.splitInto === undefined ? { ...phase, model: documentsModel(engine, phase), ...optional("skips", engine.rowSkips(phase.id, engine.record.phases[phase.id] ? phase.id : undefined, phase.closed)) } : phase) } } : checked;
    snapshot.documents = { ...withModels, ...(preview ? { start: startView(engine, preview, readAtStart) } : {}), ...(engine.settingUp ? { starting: true as const } : {}), ...optional("startError", engine.startError) };
  }
  if (state !== "complete" && state !== "folder_missing") placeHeadsUp(engine, snapshot);
  addFallbackDetails(engine, snapshot);
  // Last, so everything above is the run's own whatever holds its instructions (Kiln Run It Again, "What is held").
  if (journalHoldsRun(snapshot) && state !== "folder_missing") {
    snapshot.feature.state = "needs_you";
    if (state !== "needs_you") snapshot.feature.underlyingState = state;
  }
  return snapshot;
}

/**
 * The heads-up (Kiln Phase Model Tiers AC-FALLBACK-04): `model.forecast` on the one row Kiln
 * will launch next, while the decision on the latest readings would launch it on the fallback.
 * A planned row stands for the audits and the pull request session, the planned Preflight row
 * for the preflight.
 */
function placeHeadsUp(engine: Engine, snapshot: Snapshot): void {
  const headsUp = engine.headsUp();
  if (!headsUp) return;
  const { key, forecast } = headsUp;
  if (key === PLANNED_PREFLIGHT_KEY) { if (snapshot.preflight?.planned?.model) snapshot.preflight.planned.model.forecast = forecast; return; }
  // A requirements row stands for the key its model resolves under (Kiln Requirements Stages AC-MODEL-06).
  const stageRows = (snapshot.requirements?.rows ?? []).filter(row => row.key !== "build").map(row => ({ id: row.activityId ? `req-${row.activityId}` : row.key === "kiln:next" ? "req-next" : `${PLANNED_STAGE_PREFIX}${row.key}`, ...(row.model ? { model: row.model } : {}) }));
  const rows: { id: string; model?: ModelView; fixing?: PhaseView["fixing"]; plannedActivity?: true }[] = [...(snapshot.documents?.plan?.phases ?? []), ...snapshot.phases, ...(snapshot.activities ?? []), ...stageRows];
  // A batch of test fixes that has not started stands for the audits too, where it takes the planned Test audit row's place.
  const firstBatch = rows.find(row => row.plannedActivity && row.fixing?.batch)?.id;
  const ids = key === PLANNED_AUDITS_KEY ? ["planned-delivery-audit", "planned-test-audit", ...(firstBatch ? [firstBatch] : [])] : key === PR_PHASE_KEY ? [PR_PHASE_KEY, "planned-pull-request"] : [key];
  for (const id of ids) {
    const matching = rows.filter(row => row.id === id && row.model);
    if (!matching.length) continue;
    for (const row of matching) row.model!.forecast = forecast;
    return;
  }
}

/** Each row's phase detail keeps the fallback facts of the session that started it (AC-FALLBACK-03). */
function addFallbackDetails(engine: Engine, snapshot: Snapshot): void {
  for (const row of [...snapshot.phases, ...(snapshot.activities ?? [])]) {
    // A phase its session split shows its first child with the launched phase's facts.
    const decision = engine.detailsLaunchRoute(engine.factsKeyOf(row.id));
    if (row.details) Object.assign(row.details, decision);
    else if (decision && engine.forPhase(row.id, () => engine.current?.phaseKey) !== row.id) row.launchDecision = decision;
  }
}

/**
 * The rows with the planned rows and the batches of test fixes that have not started (Kiln Planned
 * Test Fix Batches, "Where the rows sit"): the batches after every phase row, completion phases
 * included, and before the pull request, Merge and Push rows still to come; a planned Delivery audit
 * row above them and the planned pull request row after them. They take the planned Test audit row's place.
 */
function withPlannedRows(engine: Engine, state: FeatureState, rows: PhaseView[]): PhaseView[] {
  const batches = batchRows(engine, state);
  const all = plannedRows(engine, state, rows);
  const planned = all.filter(row => !row.skippedByLimit && (!batches.length || row.id !== "planned-test-audit"));
  let result: PhaseView[];
  if (!batches.length) result = [...rows, ...planned];
  else {
    const at = rows.findIndex(row => (row.id === PR_PHASE_KEY || row.kind === "merge" || row.kind === "plan_push") && row.state !== "done");
    const [before, after] = at === -1 ? [rows, []] : [rows.slice(0, at), rows.slice(at)];
    const delivery = planned.filter(row => row.id === "planned-delivery-audit");
    result = [...before, ...delivery, ...batches, ...after, ...planned.filter(row => row.id !== "planned-delivery-audit")];
  }
  // An audit skipped at a limit of 0 keeps its row in its usual place (Kiln Optional Implementation Steps AC-ZERO-03):
  // Delivery audit's above every audit row, Test audit's above the pull request and what follows it.
  for (const skipped of all.filter(row => row.skippedByLimit)) {
    const later = (row: PhaseView) => row.id === PR_PHASE_KEY || row.id === "planned-pull-request" || row.kind === "final_delivery" || row.kind === "merge" || row.kind === "plan_push" || skipped.kind === "delivery_audit" && (row.kind === "delivery_audit" || row.kind === "test_audit");
    const at = result.findIndex(later);
    result.splice(at === -1 ? result.length : at, 0, skipped);
  }
  return result;
}

/**
 * A row for each batch of test fixes that has not started (Kiln Planned Test Fix Batches AC-BATCH-01,
 * AC-BATCH-04): planned, with the Audits choice and Change as the planned Test audit row has them, no
 * session, timing, details or link. Its name comes from the chain reading, never from an activity.
 */
function batchRows(engine: Engine, state: FeatureState): PhaseView[] {
  const { record } = engine;
  if (state === "not_started" || state === "complete" || state === "folder_missing" || engine.finished || record.completedAt) return [];
  const waiting = waitingBatches(record);
  if (!waiting) return [];
  const loop = auditNameFacts(record, waiting.audit).loop?.number;
  const model = engine.activityModel(PLANNED_AUDITS_KEY, { finished: false, auditKind: "test_audit" });
  const next = state === "paused" && batchIsNext(engine);
  return waiting.batches.map((batch, index) => {
    const fixing = { ...(loop !== undefined ? { loop } : {}), session: batch.number, batch };
    const name = auditName({ kind: "test_audit", fixing });
    return { id: waitingBatchKey(waiting.audit, batch.number), kind: "test_audit", title: name.title, file: name.line ?? "", fixing, state: index === 0 && next ? "next" : "planned", plannedActivity: true, finishedByPerson: false, model: { ...model, ...engine.modelControls(PLANNED_AUDITS_KEY, name.title, model) } };
  });
}

/**
 * Whether the first batch that has not started reads Next on a paused run: no allocated activity is
 * unfinished, no phase is left to build, and the step after the latest audit of either kind with an
 * effective result is a session of test fixes. It reads the record only, as the forecasts do.
 */
function batchIsNext(engine: Engine): boolean {
  const { record } = engine;
  const audits = record.completionAudits?.activities ?? [];
  const unfinished = [...audits.map(auditKeyOf), ...(record.preflight?.activities ?? []).map(preflightKeyOf)].some(key => !record.phases[key]?.doneAt);
  if (unfinished || recordedLeaves(record.plan ?? []).some(leaf => !effectiveRecordedClosed(record, leaf))) return false;
  const latest = [...audits].sort((a, b) => a.sequence - b.sequence).findLast(hasEffectiveResult);
  const result = latest && effectiveAudit(engine.stateDirectory, latest);
  if (!latest || !result) return false;
  const steps = stepsAfter({ kind: latest.kind, fixing: latest.continuationIndex > 1, closed: closedKinds(record), latestTestContinues: latestTestContinues({ record, stateDirectory: engine.stateDirectory }) }, result.countedOutcome, result.changedImplementation ?? false);
  return steps[0] === "session of test fixes";
}

function folderMissingSnapshot(view: import("./folder-facts.js").FolderMissingView, engine: Engine): FolderMissingSnapshot {
  const { checkedAt, repositories, plans, factsId } = view;
  const stoppedKey = engine.stoppedPhaseKey();
  const stop = stoppedKey === undefined ? undefined : engine.record.phases[stoppedKey]?.stop;
  const waitingKey = engine.waitingPhaseKey();
  const wait = waitingKey === undefined ? undefined : engine.record.phases[waitingKey]?.wait;
  const results = (key: string, checks: { passed: boolean }[], checkedAt: string) => ({ phaseId: engine.judgedId(key), checkedAt, passed: checks.filter(check => check.passed).length, failed: checks.filter(check => !check.passed).length });
  // The put-it-back command only while the panel offers the existing branch as an available start (AC-SETUP-06);
  // a panel that is blocked or withholds that start for a failed read can't yet tell (AC-FACTS-03).
  const panel = engine.folderPanel;
  const offered = !!panel && !("blocked" in panel) && !("unavailable" in panel.choices.branch);
  const restoreCommands = offered ? view.restoreCommands : [];
  const restoreUnknown = view.existingBranch.available === "unknown" || view.existingBranch.available === true && !offered;
  return { checkedAt, repositories, plans, restoreCommands, factsId, ...(restoreUnknown ? { restoreUnknown: true as const } : {}),
    // The busy line is read now, so it clears as soon as the session ends (AC-SAFE-01).
    ...(engine.folderPanel ? { panel: "blocked" in engine.folderPanel ? engine.folderPanel : livePanel(engine.folderPanel, engine) } : {}), ...(engine.folderStartProgress ? { startProgress: engine.folderStartProgress } : {}),
    ...(stop ? { stoppedResult: results(stoppedKey!, stop.checks, stop.checkedAt) } : {}),
    ...(wait ? { waitingResult: results(waitingKey!, wait.checks, wait.checkedAt) } : {}) };
}

/**
 * The stored panel with what can change without a rebuild read now: the busy line (AC-SAFE-01), and
 * Model's message and the efforts the panel's model takes, as the model catalogue arrives (AC-SETUP-01).
 */
function livePanel(stored: import("./folder-setup.js").SetupPanel, engine: Engine): import("./folder-setup.js").SetupPanel {
  const { busy: _busy, ...panel } = stored;
  void _busy;
  const busy = engine.folderBusy();
  return { ...panel, ...(busy ? { busy } : {}) };
}

/** A plan phase as Documents found lists it. */
/**
 * The repositories' passed check as the named rows stand now: "Repositories found on this
 * computer", or, while a row asks, the unpassed "<n> repository to locate" (AC-SEE-01). Each
 * phase's repositories are shown by label (AC-FOLDER-02).
 */
function withRepositoriesCheck(found: DocumentsFound, engine: Engine): DocumentsFound {
  const asking = engine.locatingRepositories.length;
  // While a start check fails on a page a reset built, Kiln says nothing about a repository it would ask about (AC-ASK-01).
  const held = asking > 0 && engine.resetCheckFailing;
  const named = (name: string) => name === REPOSITORIES_FOUND || / repositor(y|ies) to locate$/.test(name);
  // A named repository Kiln couldn't find or check since kiln run started is a failed check, in the terminal's words.
  const problems = engine.record.startedAt === undefined ? engine.repositoryProblems : [];
  const checks = found.checks.flatMap((check) => {
    if (!check.passed || !named(check.name)) return [check];
    if (problems.length > 0) return problems.map((problem) => ({ name: problem, passed: false, text: problem }));
    if (held) return [];
    return [asking === 0 ? { name: REPOSITORIES_FOUND, passed: true } : { name: `${asking} ${asking === 1 ? "repository" : "repositories"} to locate`, passed: true, locate: true as const }];
  });
  const plan = found.plan ? { ...found.plan, phases: found.plan.phases.map((phase) => ({ ...phase, repositories: phase.repositories.map((name) => engine.labelOfWritten(name)) })) } : undefined;
  return { ...found, checks, ...(plan ? { plan } : {}), ...(problems.length > 0 ? { checksFailed: true as const } : {}) };
}

/** The passed check once every named repository is found (find repositories anywhere AC-SEE-01). */
export const REPOSITORIES_FOUND = "Repositories found on this computer";
/** The passed row of the uncommitted-changes check before a start (AC-DIRTY-03). */
export const DOCUMENTS_COMMITTED = "This PRD’s documents are committed";

/** The settings' optional steps as the snapshot names them, true for on. */
function stepsView(settings: { stepsOff?: OptionalStep[] }): { deliverableReview: boolean; testHardening: boolean; refactorPass: boolean } {
  const on = stepsOn(settings);
  return { deliverableReview: on.deliverable_review, testHardening: on.test_hardening, refactorPass: on.refactor_pass };
}

function documentsPhase(phase: PlannedPhase): NonNullable<DocumentsFound["plan"]>["phases"][number] {
  return { id: phase.id, title: phase.title, ...optional("splitInto", phase.splitInto), closed: phase.closed, repositories: phase.repositories, ...optional("attended", phase.attended), ...optional("earlyMerge", phase.earlyMerge), ...(phase.splitInto === undefined ? { tier: tierView(phase) } : {}) };
}

/**
 * The phases with no child phases carrying each tier, closed or not, as their tags show them
 * (Kiln Phase Model Tiers, "Snapshot").
 */
function tierCounts(engine: Engine): Snapshot["settings"]["models"]["tiers"] {
  const counts = { demanding: 0, standard: 0, mechanical: 0, notRated: 0 };
  for (const phase of engine.shownPlan) {
    if (phase.splitInto !== undefined) continue;
    const tier = phase.modelTier?.tier;
    counts[tier ?? "notRated"]++;
  }
  return counts;
}

function optional<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return (value === undefined ? {} : { [key]: value }) as { [P in K]?: V };
}

function sessionFor(engine: Engine, phaseKey: string): SessionRecord | undefined {
  return engine.latestSession(phaseKey);
}

/** The leaf a launched leaf's session is shown as, after any split; the launched leaf when the plan doesn't have it. */
function judgedKeyFor(plan: RecordedPlanPhase[], launchedKey: string): string {
  if (launchedKey === PR_PHASE_KEY) return launchedKey;
  return judgedPhase(plan, launchedKey)?.id ?? launchedKey;
}

/** Each phase in progress as the run's screens show one, read as that phase's own, while there is more than one. */
function phasesInProgress(engine: Engine, reads: SnapshotReads, shown: string | undefined): PhaseInProgressView[] | undefined {
  const keys = engine.phasesInProgress();
  if (keys.length < 2 && !engine.wholeRunStops.length) return undefined;
  return keys.map(key => engine.forPhase(key, () => {
    const state = engine.phaseState(key);
    const phaseId = judgedKeyFor(engine.record.plan ?? [], key);
    const place = engine.placeOf(key);
    const headerState = engine.headerPhaseState(key);
    // Read in the phase's own scope, so the phase in the PRD's worktree has its own stop beside the run's.
    const stopped = engine.stoppedPhaseKey() === key && engine.record.phases[key]?.stop !== undefined;
    const controls = engine.controlView();
    const unsent = engine.commands.unsent(controls.target).map(receipt => ({ id: receipt.id, text: receipt.reply_text! }));
    // A phase a Pause now is still pausing has no stop yet: its card is the running card with the pausing panel.
    // Until the pause is released its session stays on the running card while Kiln still has it; after that, today's pausing screen on its stop.
    const current = headerState === "pausing" || !stopped && state === "working" ? withBringingIn(engine, currentView(engine, reads)) : undefined;
    const launchHeldByBilling = engine.launchHeldByBilling(key);
    const latest = state === "interrupted" || launchHeldByBilling ? engine.latestSession(key) : undefined;
    return {
      phaseId, key, state, headerState,
      ...optional("bringingIn", current?.bringingIn),
      ...(phaseId === shown ? { shown: true as const } : {}),
      ...optional("current", current),
      ...optional("steps", latest?.runs.length ? sessionSteps(engine, key, latest) : undefined),
      ...(launchHeldByBilling ? { launchHeldByBilling: true as const } : {}),
      ...optional("needsYou", stopped ? needsYouView(engine, key, "phase") : undefined),
      ...optional("waiting", state === "waiting" ? waitingView(engine, key) : undefined),
      ...optional("resumeHeldBy", engine.automaticResumeHeldBy(key)),
      ...optional("liveControl", engine.liveView()),
      workspace: { folder: displayPath(place.folder), branch: place.branch },
      controlToken: controls.token,
      ...(unsent.length ? { unsentReplies: unsent } : {}),
    };
  }));
}

function runStops(engine: Engine): RunStopView[] | undefined {
  const keys = engine.wholeRunStops;
  if (!keys.length) return undefined;
  const billing = engine.record.billing?.hold;
  return keys.map(key => engine.forPhase(key, () => {
    const stop = needsYouView(engine, key, "run")!;
    return { ...Object.fromEntries(RUN_STOP_FIELDS.flatMap(name => stop[name] === undefined ? [] : [[name, stop[name]]])), title: runStopTitle(engine, key, stop.checks), ...optional("billingAgentId", billing?.phaseKey === key ? billing.observed.agentId : undefined) } as RunStopView;
  }));
}

/**
 * The other phases a phase at Merge back is bringing in (Kiln Parallel Phases, "Bringing in
 * another's work"): those with a recorded pushed commit, done after it started. A phase marked
 * complete has none, so it is never named. No git read is needed.
 */
function bringingIn(engine: Engine, key: string): string[] | undefined {
  const { record } = engine;
  const since = record.phases[key]?.parallel?.startedAt;
  if (since === undefined) return undefined;
  const ids = Object.entries(record.phases).filter(([other, facts]) => other !== key && activityKeyKind(other) === "phase" && facts.doneAt !== undefined && facts.doneAt > since && !facts.finishedByPerson
    && Object.values(facts.repositories).some(repository => repository.pushedSha !== undefined)).map(([other]) => engine.judgedId(other));
  const order = recordedLeaves(record.plan ?? []).map(leaf => leaf.id);
  ids.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return ids.length ? ids : undefined;
}

/** A schedule reason as its plan row says it, with the stopped phase it names and any split part (AC-PAGE-04). */
function planWait(engine: Engine, plan: RecordedPlanPhase[], wait: ScheduleWait, states: ReadonlyMap<string, HeaderPhaseState>): PlanWaitView {
  switch (wait.reason) {
    case "waits_for": {
      const stopped = wait.phases.flatMap(phase => {
        const state = states.get(phase);
        return isStoppedDependency(state) ? [{ phase, state }] : [];
      })[0];
      const of = wait.phases.map(id => ({ id, of: plan.find(phase => phase.splitInto?.includes(id))?.id })).find(one => one.of !== undefined);
      return { reason: "after", phases: wait.phases, ...optional("stopped", stopped), ...(of ? { part: { phase: of.id, of: of.of! } } : {}) };
    }
    // A Pause after reads as one until it takes effect; then it is the pause in force.
    case "run_held": return { reason: "run_held", hold: wait.hold === "pause" && !engine.runPause && engine.record.pause.requestedAt !== undefined && !engine.record.pause.activeSince ? "pause_after" : wait.hold };
    case "account_at_limit": return { reason: "account_at_limit", agent: AGENT_NAMES[wait.agentId] };
    default: return wait;
  }
}

/**
 * Each plan row's line and Runs alone tag with In parallel chosen (Kiln Parallel Phases AC-PAGE-04):
 * the schedule's reason on a phase that hasn't started, and the earliest phase waiting only for a
 * place marked Next. Every other running phase's row reads as today's.
 */
function withScheduleLines(engine: Engine, views: PhaseView[], schedule: Schedule & { alone?: string }): void {
  if (engine.chosenMaximum === undefined) return;
  const plan = engine.record.plan ?? [];
  const leaves = new Map(recordedLeaves(plan).map(leaf => [leaf.id, leaf]));
  // One whose launch waits for the billing decision hasn't been interrupted: the rows after it say only that they follow it.
  const states = new Map(engine.phasesInProgress().map(key => [engine.judgedId(key), engine.launchHeldByBilling(key) && engine.phaseState(key) === "interrupted" ? "running" : engine.headerPhaseState(key)] as const));
  let marked = false;
  for (const row of views) {
    const leaf = leaves.get(row.id);
    if (!leaf || row.state === "done" || row.state === "split") continue;
    const alone: RunsAloneView | undefined = leaf.runsAlone ?? (schedule.alone === row.id ? { reason: "one_at_a_time" } : undefined);
    if (alone && (schedule.alone === row.id || !states.has(row.id))) row.runsAlone = alone;
    const wait = schedule.waits.get(row.id);
    if (!wait) continue;
    row.waits = planWait(engine, plan, wait, states);
    if (wait.reason === "no_place" && !marked) { marked = true; row.state = "next"; }
    else if (row.state === "next") row.state = "planned";
  }
}

/** The title a stop of the whole run is named by in the state row (AC-PAGE-03, mockup 16). */
function runStopTitle(engine: Engine, key: string, checks: readonly CheckResult[]): string {
  if (key !== RUN_KEY) return "Billing needs a decision";
  const failing = checks.filter(check => !check.passed).map(check => check.name);
  if (failing.includes(PLAN_CHECK)) return "The phase plan doesn't read";
  if (failing.includes("Feature branch current")) return "The feature branch isn't current";
  return "The run is stopped";
}

/**
 * The header while phases run side by side (Kiln Parallel Phases AC-PAGE-03): the state row while
 * more than one phase holds a place, the whole run is stopped, or the one phase in progress has its
 * next launch held back (Kiln Run It Again AC-LIVE-01), and with In parallel chosen the
 * maximum and the line's addition while any phase holds a place.
 */
function headerView(engine: Engine, plan: RecordedPlanPhase[], schedule: (Schedule & { alone?: string }) | undefined): HeaderView | undefined {
  const keys = engine.phasesInProgress();
  const maximum = engine.chosenMaximum;
  const stops = engine.wholeRunStops;
  if (!keys.length || keys.length < 2 && maximum === undefined && !stops.length) return undefined;
  const phases = keys.map(key => ({ key, id: engine.judgedId(key), state: engine.headerPhaseState(key) }));
  let state: HeaderView["state"];
  if (stops.length) {
    const first = engine.forPhase(stops[0]!, () => needsYouView(engine, stops[0]!, "run"));
    state = { kind: "needs_you", phases: [], inProgress: keys.length, ...(first ? { runStop: { title: runStopTitle(engine, stops[0]!, first.checks), stoppedAt: first.stoppedAt } } : {}) };
  } else if (keys.length > 1) {
    const kind = HEADER_ORDER.find(one => phases.some(phase => phase.state === one))!;
    const named = phases.filter(phase => phase.state === kind);
    const stoppedAt = kind === "needs_you" ? engine.forPhase(named[0]!.key, () => needsYouView(engine, named[0]!.key))?.stoppedAt : undefined;
    const title = named.length === 1 ? plan.find(phase => phase.id === named[0]!.id)?.title : undefined;
    state = { kind, phases: named.map(phase => phase.id), inProgress: keys.length, ...optional("stoppedAt", stoppedAt), ...optional("title", title) };
  } else if (engine.launchHeldBack(keys[0]!)) {
    // Today's words would say the one phase is being implemented; nothing runs for it until its launch is let go (Kiln Run It Again AC-LIVE-01).
    const [{ id, state: kind }] = phases as [typeof phases[number]];
    state = { kind, phases: [id], inProgress: 1, ...optional("title", plan.find(phase => phase.id === id)?.title) };
  }
  return { ...optional("state", state), ...optional("maximum", maximum), ...optional("addition", maximum === undefined ? undefined : headerAddition(engine, phases, schedule, stops.length > 0)) };
}

/**
 * The header as the engine stands now, for the terminal's account of where the PRD stands (Kiln
 * Parallel Phases AC-PAGE-03, Kiln v1 AC-START-09), which says what the page's header says.
 */
export function headerOf(engine: Engine): HeaderView | undefined {
  const schedule = engine.scheduleView();
  return !schedule && !engine.severalInProgress ? undefined : headerView(engine, engine.record.plan ?? [], schedule);
}

/** The first row of AC-PAGE-03's table that applies. */
function headerAddition(engine: Engine, phases: { id: string; state: HeaderPhaseState }[], schedule: (Schedule & { alone?: string }) | undefined, runStopped: boolean): HeaderAddition | undefined {
  if (runStopped) return { kind: "run_stopped" };
  if (!schedule) return undefined;
  const waits = [...schedule.waits];
  for (const stopped of phases.filter(phase => phase.state === "needs_you")) {
    const waiting = waits.filter(([, wait]) => wait.reason === "waits_for" && wait.phases.includes(stopped.id)).map(([id]) => id);
    if (waiting.length) return { kind: "wait_for_stopped", phases: waiting, stopped: stopped.id };
  }
  const alone = schedule.alone ?? waits.find(([, wait]) => wait.reason === "waits_to_run_alone")?.[0] ?? schedule.starts.find(id => recordedLeaves(engine.record.plan ?? []).find(leaf => leaf.id === id)?.runsAlone);
  if (alone !== undefined) return { kind: "runs_alone", phase: alone };
  const free = waits.find(([, wait]) => wait.reason === "no_place")?.[0];
  if (free !== undefined) return { kind: "starts_when_one_finishes", phase: free };
  return waits.length ? { kind: "nothing_else" } : undefined;
}

/** Whether a row's phase has a session under way now, its own when several phases do. */
function underWay(engine: Engine, state: FeatureState, key: string | undefined, rowId: string): boolean {
  const beside = engine.phasesInProgress().length > 1 || engine.wholeRunStops.length > 0;
  const current = beside && key !== undefined ? engine.forPhase(key, () => engine.current) : engine.current;
  return current !== undefined && judgedKeyFor(engine.record.plan ?? [], current.phaseKey) === rowId && (state === "implementing" || beside) && engine.underWay(current.phaseKey);
}

/**
 * How the row of a step that has begun and isn't done reads (Kiln Run It Again, "One predicate"):
 * `working` only while it is under way, and otherwise what stopped it, or the step to run next.
 *
 *   begunState(engine, "req-draft-prd-1", "running")  // { state: "next", interrupted: true } after a restart cut its session off
 */
function begunState<Working extends string>(engine: Engine, key: string, working: Working): { state: Working | "needs_you" | "waiting" | "next"; interrupted?: true; unconfirmed?: UnconfirmedView } {
  const facts = engine.record.phases[key];
  if (facts?.stop || engine.record.billing?.hold?.phaseKey === key) return { state: "needs_you" };
  if (facts?.wait) return { state: "waiting" };
  if (engine.underWay(key)) return { state: working, ...unconfirmedField(engine, key) };
  return { state: "next", ...(engine.cutOff(key) || engine.launchHeldBack(key) === "exit" ? { interrupted: true as const } : {}) };
}

/** Whether a phase has begun: it holds a place in the run, or a session was launched for it. */
function begun(engine: Engine, key: string): boolean { return engine.phasesInProgress().includes(key) || !!engine.record.phases[key]?.sessionIds.length; }

/** The current activity with the phases it brings in while it is at Merge back (AC-PAGE-02), with one phase in progress or several. */
function withBringingIn(engine: Engine, current: Snapshot["current"]): Snapshot["current"] {
  const key = engine.current?.phaseKey;
  if (!current || key === undefined || !atMergeBack(current.steps)) return current;
  return { ...current, ...optional("bringingIn", bringingIn(engine, key)) };
}

function currentView(engine: Engine, reads: SnapshotReads): Snapshot["current"] {
  const current = engine.current;
  if (!current) return undefined;
  const plan = engine.record.plan ?? [];
  const session = current.session;
  const tier = isPhaseKey(current.phaseKey) && current.phaseKey !== PR_PHASE_KEY ? { tier: engine.tierOf(judgedKeyFor(plan, current.phaseKey)) } : {};
  if (!session) {
    // Until its session exists, the card takes the row's choice (Kiln Phase Model Tiers, "Snapshot").
    const choice = engine.activityModel(current.phaseKey, { finished: false }).choice;
    return { phaseId: current.phaseKey, ...tier, ...optional("choice", choice), model: choice?.modelName ?? "", ...optional("effort", choice?.effort), steps: engine.auditActivity(current.phaseKey) || isPreflightKey(current.phaseKey) ? [] : withSkippedSteps(engine, current.phaseKey, stepStates([], choice?.agentId ?? engine.agentOf(current.phaseKey), engine.mergesBack(current.phaseKey))), repositories: [] };
  }
  const followUp = session.runs.some((run, index) => run.cause === "person_resume" && (run.note !== undefined || session.runs[index - 1]?.limitRefusal === undefined));
  const steps = sessionSteps(engine, current.phaseKey, session).map(step => followUp && step.state === "current" ? { ...step, state: "observed" as const } : step);
  const latestStep = [...session.steps].sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1)).at(-1);
  let seen: { text: string; at: string } | undefined;
  const place = engine.placeOf(current.phaseKey);
  if (latestStep) seen = { text: stepLine(latestStep.name, place.own), at: latestStep.startedAt };
  if (session.lastSkill && (!seen || session.lastSkill.at > seen.at)) seen = { text: `${session.lastSkill.name} skill started`, at: session.lastSkill.at };
  return {
    ...(deliveryEnabled(engine.record) && processConfirmed(current) ? { deliveryActivity: observedDeliveryActivity(engine, session, reads.output) } : {}),
    phaseId: judgedKeyFor(plan, current.phaseKey),
    ...tier,
    choice: sessionChoice(session),
    ...optional("fallback", cardFallback(engine, current.phaseKey, session)),
    ...sessionDetails(engine, current.phaseKey, session),
    sessionId: session.sessionId,
    ...(place.own ? { worktreePath: displayPath(place.prdWorktree), branch: place.branch } : {}),
    model: session.modelDisplayName,
    ...optional("effort", session.effort),
    ...optional("startedAt", session.runs[0]?.startedAt),
    steps,
    ...(followUp ? { followUp: true } : {}),
    ...optional("seenInSession", seen),
    ...optional("latestLine", current.latestLine),
    repositories: labelled(engine, current.commits),
    ...(processConfirmed(current) && current.reader?.reviewerWorking ? { reviewerWorking: true } : {}),
    ...optional("runningToolCall", processConfirmed(current) ? current.reader?.runningToolCall : undefined),
    ...unconfirmedField(engine, current.phaseKey),
  };
}

/** Why, and since when, Kiln can't tell whether an activity's session still runs; nothing while it can. */
function unconfirmedField(engine: Engine, key: string): { unconfirmed?: UnconfirmedView } {
  const found = engine.unconfirmed(key);
  return found ? { unconfirmed: { since: found.since, reason: found.reason } } : {};
}

/** The rows with each one under way whose session Kiln can't check saying so. */
function checkedRows(engine: Engine, rows: PhaseView[]): PhaseView[] {
  return rows.map(row => row.state === "implementing" && !row.unconfirmed ? { ...row, ...unconfirmedField(engine, row.id) } : row);
}

/**
 * The card's fallback facts (AC-FALLBACK-03): an activity that started on the fallback says so in
 * every later session too, from the session that started it; otherwise the current session's own
 * decision, its "fallback wasn't used" note included.
 */
function cardFallback(engine: Engine, key: string, session: SessionRecord): FallbackView | undefined {
  const started = engine.startedSessionOf(key);
  const from = started?.launch?.fallback?.used ? started : session;
  return from.launch?.fallback ? fallbackView(from.launch.fallback, from.launch.from) : undefined;
}

/** A started step's line on Phase detail (UI-010 item 11). */
function stepLine(name: string, mergesBack: boolean): string {
  switch (name) {
    case "Build":
      return "implement-from-requirements skill started";
    case "Deliverable review":
      return "deliverable-review skill started";
    case "Test hardening":
      return "test-hardening skill started";
    case "Refactor pass":
      return "refactor-pass skill started";
    case "Commit":
      return "git commit after test hardening seen";
    default:
      return mergesBack ? "merge back started" : "git push seen";
  }
}

function needsYouView(engine: Engine, phaseKey: string, scope: "activity" | "phase" | "run" = "activity"): Snapshot["needsYou"] {
  const { record } = engine;
  const billing = record.billing?.hold?.phaseKey === phaseKey ? record.billing.hold : undefined;
  const hold = scope === "phase" ? undefined : billing;
  const retainedStop = record.phases[phaseKey]?.stop;
  // A hold's own run and rows govern (waivers "Check Runs"); where the activity has run, the Billing approval row is shown beside them, outside the run.
  const holdRows = hold ? hold.checks ?? retainedStop?.checks ?? record.phases[phaseKey]?.wait?.checks ?? [] : [];
  const stop = hold ? { kind: "billing" as const, at: hold.at, checkedAt: hold.run?.at ?? hold.at, ...optional("run", hold.run), ...optional("rowsAreCompletionChecks", hold.rowsAreCompletionChecks), checks: holdRows.some(check => check.name === "Billing approval") ? holdRows : [...holdRows, { name: "Billing approval", passed: false, facts: [hold.reason, ...hold.observed.sources] }], ...(retainedStop?.limit ? { limit: retainedStop.limit } : {}) } : retainedStop!;
  // The run card shows the hold's own checks and time, including the approval it asks for.
  const phaseRecovery = scope === "run" ? undefined : engine.phaseRecoveryView();
  const plan = record.plan ?? [];
  const isPr = phaseKey === PR_PHASE_KEY;
  const judged = judgedKeyFor(plan, phaseKey);
  // A loop stop saved by Kiln 1.3.0 shows its one line, never a stored check, so it is never waivable; Check again clears it ("Upgrade").
  const loopStop = !hold && stop.kind === "loop_limit";
  const checks = [...(loopStop ? [{ name: "Audit loop limit", passed: false, reason: true as const, facts: [LOOP_STOP_LINE] }] : []), ...(phaseRecovery ? retainedStop?.checks ?? [] : loopStop ? [] : stop.checks)].map(check => auditCheckTitle(phaseKey, check));
  const checkRun = phaseRecovery ? retainedStop?.run : stop.run;
  const bookkeeping = !hold && !phaseRecovery && stop.kind === "done_check" ? bookkeepingStop(record, judged, checks) : undefined;
  const base = {
    phaseId: judged,
    kind: stop.kind,
    checks,
    counts: checkCounts(checks),
    ...optional("checkRun", checkRun),
    ...((phaseRecovery ? retainedStop?.rowsAreCompletionChecks : stop.rowsAreCompletionChecks) ? { rowsAreCompletionChecks: true as const } : {}),
    ...(engine.recheckRunsCompletion(phaseKey) ? { recheckRunsAll: true as const } : {}),
    ...(engine.accountCheckFailed(phaseKey) ? { accountCheckFailed: true as const } : {}),
    ...(scope === "phase" && billing ? {} : { markComplete: engine.markCompleteOffer() }),
    ...(phaseRecovery ? { phaseRecovery, ...optional("checkedAt", retainedStop?.checkedAt) } : { checkedAt: stop.checkedAt }),
    ...(engine.checking ? { checking: true as const } : {}),
    resumeOffered: engine.resumeOffered(phaseKey),
    ...(engine.launchesNewSession(phaseKey) ? { newSession: true as const } : {}),
    ...optional("limit", stop.limit === undefined ? undefined : { ...limitView(engine, phaseKey, stop.limit, false), ...optional("refusedAgainAt", stop.limit.refusedAgainAt) }),
    // A bookkeeping stop has no session to restart or carry on: the work is done.
    ...(bookkeeping ? { bookkeeping } : restartFacts(engine, phaseKey, checkRun)),
    ...preflightStopFacts(engine, phaseKey),
    // Only a phase carries the line; an audit, preflight or final delivery stop never shows the card.
    ...optional("attended", isPhaseKey(phaseKey) ? plan.find(phase => phase.id === judged)?.attended : undefined),
    ...optional("locate", locateView(engine, retainedStop?.locate ?? hold?.locate)),
    ...optional("workspace", engine.workspaceAtStop(phaseKey)),
    // At a billing hold the hold's page is shown and its heading governs.
    ...optional("ownStep", hold ? undefined : retainedStop?.ownStep),
  };
  const session = stop.kind === "plan" || stop.kind === "selection" ? undefined : sessionFor(engine, phaseKey);
  // Resume, reply and the terminal command read the latest conversation, or the latest launch when none began (run restart "A session record with no run").
  const recovery = session ? engine.recoverySession(phaseKey) ?? session : undefined;
  // The folder the session started in; with no session, the one the phase's next session would start in (AC-SPACE-04).
  const place = engine.placeOf(phaseKey);
  const folder = session ? engine.workingDirectoryOf(session) : place.folder;
  const auditTask = engine.auditRecoveryTask(phaseKey, folder);
  const preflight = engine.preflightActivity(phaseKey);
  // A requirements session's fresh session gets that stage, feedback or review session's own prompt (AC-STAGE-04).
  const requirementsStage = engine.requirementsStageOf(phaseKey);
  const originalPrompts = (ran: boolean) =>
      requirementsStage ? engine.requirementsStagePrompt(requirementsStage) :
      phaseKey === MERGE_KEY ? engine.mergePrompt(folder) :
      isPlanPushKey(phaseKey) ? engine.planPushPrompt(phaseKey) :
      preflight ? engine.preflightPrompt(preflight, folder) :
      auditTask ? auditRecoveryPrompt(auditTask, engine.deliveryAuthority()) :
      isPr
        ? pullRequestSessionPrompt({
            deliveryAuthority: engine.deliveryAuthority(),
            featureName: engine.paths.featureName,
            prdFile: engine.pathFrom(folder, engine.prdFile()),
            branch: record.settings.featureBranch,
            repositories: engine.pullRequestRepositories().map((entry) => ({
              name: entry.name,
              github: entry.github,
              worktreePath: expandHome(entry.worktreePath),
              baseBranch: entry.baseBranch,
              isPrd: entry.kind === "prd",
            })),
            deliveryBlock: engine.deliveryBlockNow(),
          })
        : freshSessionPrompt(engine.phasePromptValues(engine.fileOf(judged) ?? "", folder, phaseKey), ran);

  // The fresh-session command and its prompt name the agent the activity's next session runs on:
  // what it started on, or for one that hasn't started its current choice (Kiln Phase Model Tiers AC-PICK-07).
  const nextAgent = engine.agentOf(phaseKey);
  const started = engine.startedSessionOf(phaseKey);
  const choice = engine.standingChoice(phaseKey);
  const nextModel = started?.cursor?.launchSpec ?? started?.model ?? choice.launchSpec ?? choice.model ?? "";
  const freshBilling = engine.billing.forTarget(engine.billingTarget(nextAgent, nextModel));
  const freshPermitted = freshBilling.canLaunch && (nextAgent !== "codex" || reviewedCodexHome(record.billing, freshBilling.next, engine.environment));
  const terminalSpendingReason = freshPermitted ? undefined : freshBilling.next?.readinessError ?? engine.billingRemedy(freshBilling.next, "before opening a terminal session");
  const prompts = (ran: boolean) => terminalSpendingReason ? "" : nextAgent === "codex" && session?.agentId === "codex" && session.kind === "phase" && session.codex ? codexSessionPrompt(originalPrompts(ran), session.codex.launchIntent.skills) : originalPrompts(ran);
  const freshSessionCommand = terminalSpendingReason ? "" : nextAgent === "cursor" ? cursorCommand(folder, nextModel) : nextAgent === "codex" ? codexCommand(folder) : nextAgent === "antigravity" ? antigravityCommand(folder) : claudeCommand(folder);
  if (!session) return { ...base, ...optional("terminalSpendingReason", terminalSpendingReason), stoppedAt: stop.at, freshSessionPrompt: prompts(false), freshSessionCommand };

  const run = session.runs.at(-1);
  const sessionFacts = {
    ...sessionDetails(engine, phaseKey, session),
    sessionId: session.sessionId,
    model: session.modelDisplayName,
    ...optional("effort", session.effort),
    ...optional("choiceSource", choiceSource(engine, phaseKey, session)),
    ...optional("sessionStartedAt", session.runs[0]?.startedAt),
    // A preflight is read from its report alone, so its stop never lists them ("Deciding the result").
    ...optional("refusedActions", preflight ? undefined : refusedActionsOf(session)),
    repositories: labelled(engine, engine.stoppedCommits?.phaseKey === phaseKey ? engine.stoppedCommits.commits : []),
  };
  const everStarted = session.runs.some((candidate) => candidate.pid !== undefined);
  const lines = engine.outputLines(session);
  const endedAt = run?.endedAt ?? stop.at;
  // `claude --resume` needs the conversation the reopen check finds available (OUT-003; run restart AC-CARRY-01).
  // For an activity that hasn't started, only while its current choice is the one that session ran on (AC-PICK-07).
  // The saved conversation is judged as Kiln's own Resume judges it: an optional account reading that failed doesn't withhold it (AC-SPEND-04).
  const permitted = resumeBillingPermits(engine, recovery!);
  const resumable = permitted && recovery!.runs.some(candidate => candidate.pid !== undefined) && engine.reopenMatchesChoice(phaseKey, recovery!) && engine.reopenCheck(phaseKey).state === "available"
    // A stopped audit's terminal steps go by its main card, so they never open a conversation it says never began (Kiln Run It Again AC-PAGE-06).
    && (!engine.stoppedAudit(phaseKey) || engine.auditCard(phaseKey) === "reply") && (() => { const hold = holdOn(record, phaseKey); return !hold || hold.state === "released" || hold.kind !== "delivery_recovery" && hold.releasedAt !== undefined; })();
  // A held Pause now keeps its command from the release on, whatever later readings find (Kiln Pause Now, "The Paused Page").
  const resumeFolder = engine.workingDirectoryOf(recovery!);
  const resumeInTerminal = (endedOnItsOwn: boolean, time: string) => ({
    resumeCommand: recovery!.cursor ? cursorCommand(resumeFolder, recovery!.cursor.launchSpec, recovery!) : recovery!.agentId === "codex" ? codexResumeCommand(resumeFolder, recovery!) : recovery!.agentId === "antigravity" ? antigravityResumeCommand(resumeFolder, recovery!) : record.liveControl ? resumeCommand(resumeFolder, recovery!.sessionId, process.platform, true) : resumeCommand(resumeFolder, recovery!.sessionId),
    ...(engine.deliveryAuthority() ? { resumePrompt: resumePrompt({
      deliveryAuthority: engine.deliveryAuthority(phaseKey),
      agentId: session.agentId ?? "claude_code",
      endedOnItsOwn,
      time,
      ...(auditTask ? { auditTask } : isPr ? {} : { phaseDoc: engine.pathFrom(folder, `${engine.paths.prdDirectoryFromRoot}/${engine.fileOf(judged) ?? ""}`, place.prdWorktree), skipSteps: engine.skipStepsOf(phaseKey), ...engine.parallelResume(phaseKey) }),
      multiRepository: isPr ? engine.pullRequestRepositories().length > 1 : folder !== place.prdWorktree,
    }) } : {}),
  });
  if (stop.kind === "not_resumable") {
    // In place of AC-STOP-02's list: when the session was interrupted, its last lines, and the
    // fresh session with no resume command (AC-KEEP-05). The interrupted run is the one before the failed
    // resume, or the latest when Kiln found the conversation gone before it launched anything (Kiln Run It Again AC-PAGE-01).
    // After the person's Resume (usage-limit recovery AC-RESUME-04) that run may have ended on its own: then it stopped at its end.
    const ranIndex = lastRunIndexThatRan(engine.stateDirectory, session);
    const ran = session.runs[ranIndex];
    const failedResume = session.runs[ranIndex + 1];
    const pressedResume = failedResume !== undefined && run?.cause === "person_resume";
    // It ended on its own unless an interruption was recorded, no end was, or Kiln was resuming an interruption it hadn't recorded.
    const endedOnItsOwn = ran?.endedAt !== undefined && ran.interruptedAt === undefined && ran.interruptedBy === undefined && failedResume?.cause !== "resume";
    const ended = endedOnItsOwn ? ran.endedAt : undefined;
    const lastOutput = ran?.interruptedAt === undefined && ended === undefined;
    const stoppedAt = ran?.interruptedAt ?? ended ?? (ran ? engine.runLastOutputAt(session, ranIndex) : undefined) ?? endedAt;
    const messageRun = endedOnItsOwn && (engine.stoppedPhase() === phaseKey || engine.stoppedAudit(phaseKey)) ? lastRecordedRun(session) : undefined;
    const finalMessage = agentMessage(messageRun);
    return {
      ...base,
      ...sessionFacts,
      stoppedAt,
      ...(lastOutput ? { stoppedAtIsLastOutput: true as const } : {}),
      ...(pressedResume ? { pressedResume: true as const } : {}),
      ...(endedOnItsOwn ? { endedOnItsOwn: true as const } : {}),
      // A stopped phase's first card gives the latest launch's last recorded final message (AC-CASE-04),
      // apart from a resume after an interruption, which keeps the interrupted run's last lines (Kiln v1 AC-KEEP-05).
      ...(finalMessage === undefined ? { lastLines: stopExcerpt(lines) } : { finalMessage }),
      // A stopped audit whose conversation can be reopened after all leads with Resume, and its terminal steps with it (Kiln Run It Again AC-PAGE-06).
      ...(resumable && engine.stoppedAudit(phaseKey) ? resumeInTerminal(endedOnItsOwn, stoppedAt) : {}),
      ...optional("terminalSpendingReason", terminalSpendingReason),
      freshSessionPrompt: prompts(true),
      freshSessionCommand,
      outputLineCount: lines.length,
      sessionEndedAt: endedAt,
      steps: sessionSteps(engine, phaseKey, session),
    };
  }
  // An interrupted session Kiln stopped instead of resuming shows when it was interrupted and its last lines (AC-OUTSIDE-04).
  // So does a stopped audit whose Resume was interrupted before it had its prompt (Kiln Run It Again AC-PAGE-01).
  const cutOff = engine.stoppedAudit(phaseKey) ? interruptedReopening(engine.stateDirectory, session) : undefined;
  const interrupted = cutOff ? { at: cutOff.interruptedAt ?? endedAt, atIsLastOutput: cutOff.interruptedAt === undefined } : stop.interrupted;
  // A stopped phase's first card gives the latest launch's last recorded final message, the one the
  // carry-on prompt carries, so a resume that couldn't spawn still shows it (AC-CASE-04).
  const messageRun = engine.stoppedPhase() === phaseKey ? lastRecordedRun(session) : run;
  const finalMessage = interrupted === undefined ? agentMessage(messageRun) : undefined;
  return {
    ...base,
    ...sessionFacts,
    stoppedAt: interrupted?.at ?? endedAt,
    ...(interrupted?.atIsLastOutput ? { stoppedAtIsLastOutput: true as const } : {}),
    ...optional("interrupted", interrupted),
    ...optional("finalMessage", finalMessage),
    ...optional("exitCode", run?.exitCode),
    ...optional("signal", run?.signal),
    ...optional("spawnError", run?.spawnError),
    ...(everStarted ? optional("lastSkill", session.lastSkill) : {}),
    ...(finalMessage === undefined ? { lastLines: stopExcerpt(lines) } : {}),
    ...(finalMessage === undefined && interrupted === undefined && run?.hookStop ? { stoppedByHook: true as const } : {}),
    ...(resumable ? resumeInTerminal(stop.interrupted === undefined, stop.interrupted?.at ?? endedAt) : {}),
    ...optional("terminalSpendingReason", terminalSpendingReason),
    freshSessionPrompt: prompts(everStarted),
    freshSessionCommand,
    outputLineCount: lines.length,
    sessionEndedAt: endedAt,
    steps: sessionSteps(engine, phaseKey, session),
  };
}

/**
 * A stopped phase's restart facts (run restart "A Stopped Phase's Facts"): its case, work, the
 * latest conversation's running time, What Kiln found, Nothing to check yet, the reopen check and
 * the two session-starting buttons. A held page whose conversation can't be reopened gets only
 * its work, the reopen check and the carry-on button (AC-CARRY-06).
 */
/**
 * A done-check stop on a phase a Kiln session finished, its check passing then, whose only failing item asks for a
 * current assessment of the phase's own: the shared documents changed after the finish and no session is left to
 * assess them again, so only Kiln's record is out of date. Not when a person or a waiver finished it, when it never
 * had an assessment, or when it had a binding, which only a change to its own phase document ends; a material change to
 * a closed phase's document stops Kiln as a plan problem before this check.
 */
function bookkeepingStop(record: PrdRecord, phaseId: string, checks: CheckResult[]): { finishedBy: string } | undefined {
  const finished = finishedBy(record, phaseId);
  const delivery = record.developmentDelivery;
  if (!finished || finished[1].finishedByPerson || finished[1].waiverId || delivery?.accepted?.some(one => one.phaseId === phaseId)) return undefined;
  if (!delivery?.assessments.some(one => sameOwner(one, { owner: { kind: "phase", phaseId } }))) return undefined;
  const failing = checks.filter(check => !check.passed);
  const assessmentOnly = failing.length > 0 && failing.every(check => check.name === DELIVERY_CHECK && check.facts.length > 0 && check.facts.every(fact => fact === `Phase ${phaseId} needs a current development-delivery assessment.`));
  return assessmentOnly ? { finishedBy: finished[0] } : undefined;
}

/** What Resume meets at each of these activities that has a saved conversation to reopen. */
function resumesView(engine: Engine, keys: (string | undefined)[]): Snapshot["resumes"] {
  const rows = [...new Set(keys)].flatMap(activityKey => {
    const session = activityKey === undefined ? undefined : engine.startedSessionOf(activityKey);
    if (!session) return [];
    // A phase its session split is shown as its first child, which the screens look it up by.
    const billingPermits = resumeBillingPermits(engine, session);
    return [...new Set([activityKey!, judgedKeyFor(engine.record.plan ?? [], activityKey!)])].map(key => ({ activityKey: key, billingPermits }));
  });
  return rows.length ? rows : undefined;
}

/**
 * Whether a saved conversation's billing lets it be resumed, judged as Kiln's own
 * Resume judges it: an optional account reading that failed doesn't withhold it; a sign-out or a
 * separate API route now in effect does (AC-SPEND-04).
 */
function resumeBillingPermits(engine: Engine, session: SessionRecord): boolean {
  const target = engine.resumeBillingTarget(session);
  const billing = engine.billing.forTarget(target);
  const env = session.conversation?.codexHome ? { ...engine.environment, CODEX_HOME: session.conversation.codexHome } : engine.environment;
  return billing.canLaunch && (session.agentId !== "codex" || reviewedCodexHome(engine.record.billing, billing.next, env, target.subscriptionContinuation));
}

/**
 * A stop on a preflight key (build preflight "Display Contract"): at the preflight stop its
 * headline, items and the line under the headline; at a launch-check or done-check stop, Start again.
 */
function preflightStopFacts(engine: Engine, phaseKey: string): Partial<NonNullable<Snapshot["needsYou"]>> {
  const activity = engine.preflightActivity(phaseKey);
  if (!activity) return {};
  if (engine.preflightStopKey() !== phaseKey) {
    const start = engine.startAgainControl();
    return start.offered ? { startAgain: { available: start.available, ...optional("reason", start.reason) } } : {};
  }
  const { record } = engine;
  const next = engine.preflightNextActivity(activity);
  const built = recordedLeaves(record.plan ?? []).some(leaf => effectiveRecordedClosed(record, leaf)) || activityHistory(record, engine.stateDirectory).some(one => one.kind !== "preflight" && (record.phases[one.key]?.sessionIds.length ?? 0) > 0);
  const stop = record.phases[phaseKey]!.stop!;
  const items = activity.result?.items ?? stop.checks.find(check => check.name === "Preflight")?.facts ?? [];
  return { preflight: {
    headline: activity.result?.headline ?? `Preflight: ${items.length} ${items.length === 1 ? "item needs" : "items need"} you`,
    items,
    nextActivity: { kind: next.kind, ...optional("key", next.key), title: next.title },
    line: `${built ? "" : "Nothing has been built. "}Settle these and check again, and Kiln ${engine.preflightVerb(phaseKey)} ${next.name}.`,
  } };
}

/**
 * What Kiln found when a step's latest launch never began a conversation, and the last message of
 * the conversation before it (Kiln Run It Again AC-RETRY-03), on any step's stop. A step other than
 * a phase leaves them out where its page already says why: a choice or plan to change, a usage limit.
 * A held step keeps its hold and its page when what it was resumed with never began, so it says so there.
 */
function launchFacts(engine: Engine, phaseKey: string): Partial<NonNullable<Snapshot["needsYou"]>> {
  const stop = engine.record.phases[phaseKey]?.stop;
  const latest = engine.latestSession(phaseKey);
  if (!latest?.runs.length) return {};
  if (holdOn(engine.record, phaseKey)) { if (!failedUnsent(latest.runs.at(-1)!)) return {}; }
  else if (!stop || engine.stoppedPhase() !== phaseKey && (stop.kind === "selection" || stop.kind === "plan" || stop.limit)) return {};
  const audit = engine.stoppedAudit(phaseKey);
  // Its page says such a launch ended before it began, which isn't known of one whose prompt may have been taken.
  if (audit && latest.runs.at(-1)!.handoff === "send_intent") return {};
  if (audit && reopeningCutOff(engine.stateDirectory, latest, stop?.interrupted?.at)) return {};
  const refusedReopen = audit && engine.reopenCheck(phaseKey).reason === "reopen_failed";
  const failure = launchFailure(engine.stateDirectory, latest, engine.workingDirectoryOf(latest), engine.placeOf(phaseKey).prdWorktree, one => engine.outputLines(one), refusedReopen);
  if (!failure) return {};
  const earlier = engine.recoverySession(phaseKey);
  if (!earlier || !conversationBegan(engine.stateDirectory, earlier)) return { launchFailure: failure };
  const message = agentMessage(lastRecordedRun(earlier));
  const run = earlier.runs.findLast((_, index) => runBegan(engine.stateDirectory, earlier, index))!;
  return { launchFailure: failure, conversationMessage: { ...(message ? { finalMessage: message } : { lastLines: stopExcerpt(engine.outputLines(earlier)) }), endedAt: run.endedAt ?? run.startedAt } };
}

/** What a stopped audit's page shows beyond its stop: its work, its one main card and what running it again starts (Kiln Run It Again, "Snapshot"). */
function stoppedAuditView(engine: Engine, phaseKey: string): StoppedAuditView {
  const mainCard = engine.auditCard(phaseKey);
  const latest = engine.latestSession(phaseKey)!;
  const began = runBegan(engine.stateDirectory, latest, latest.runs.length - 1) && !interruptedReopening(engine.stateDirectory, latest);
  const everBegan = engine.conversationBegan(phaseKey);
  const work = engine.auditWorkOf(phaseKey);
  const control = engine.runAuditAgainControl();
  return {
    kind: engine.auditActivity(phaseKey)!.kind, began, mainCard,
    ...optional("work", work),
    ...(everBegan ? { reopen: engine.reopenCheck(phaseKey) } : {}),
    ...(!began && everBegan ? engine.earlierAuditMessage(phaseKey) : {}),
    ...(mainCard === "run_again" ? { runAgain: { available: control.available, ...optional("reason", control.reason), startsFrom: everBegan ? "earlier_session" as const : "nothing" as const, runsOn: engine.auditRunsOn(phaseKey) } } : {}),
  };
}

function restartFacts(engine: Engine, phaseKey: string, checkRun: CheckRun | undefined): Partial<NonNullable<Snapshot["needsYou"]>> {
  const hold = holdOn(engine.record, phaseKey);
  const work = engine.workOf(phaseKey);
  const carry = engine.carryOnControl();
  const carryOn = carry.offered ? { available: carry.available, ...optional("reason", carry.reason) } : undefined;
  if (hold) {
    const found = launchFacts(engine, phaseKey);
    if (!hold.history || engine.heldHistoryKey() !== phaseKey) return found;
    const uncertain = engine.messageReceipts(hold.target).some(r => r.message?.delivery === "uncertain");
    return { ...found, ...optional("work", work), reopen: hold.history, ...(carryOn ? { carryOn: { ...carryOn, endsHold: hold.kind === "delivery_recovery" || uncertain ? "message" as const : "takeover" as const } } : {}) };
  }
  if (engine.stoppedPhase() !== phaseKey) return { ...launchFacts(engine, phaseKey), ...(engine.stoppedAudit(phaseKey) ? { audit: stoppedAuditView(engine, phaseKey) } : {}) };
  const stoppedCase = engine.stoppedCase(phaseKey);
  const began = stoppedCase !== "could_not_start";
  const conversation = began ? engine.recoverySession(phaseKey) : undefined;
  const ranMs = conversation?.runs.length ? runTiming(conversation.runs.map((run, index) => ({ startedAt: run.startedAt, ...optional("interruptedAt", run.interruptedAt), endedAt: run.endedAt ?? runLastOutputAt(engine.stateDirectory, conversation, index) ?? run.startedAt })), conversation.runs[0]!.startedAt, conversation.runs.at(-1)!.endedAt ?? engine.clock().toISOString()).runningMs : undefined;
  const known = work && !("unknown" in work) ? work : undefined;
  const start = engine.startAgainControl();
  return {
    case: stoppedCase,
    ...optional("work", work),
    ...optional("conversationRanMs", ranMs),
    ...launchFacts(engine, phaseKey),
    ...(known?.builtNothing && checkRun?.origin === "stop" ? { nothingToCheck: true as const } : {}),
    ...(began ? { reopen: engine.reopenCheck(phaseKey) } : {}),
    ...optional("carryOn", carryOn),
    ...(start.offered ? { startAgain: { available: start.available, ...optional("reason", start.reason) } } : {}),
    ...optional("catchUp", labelledCatchUp(engine, engine.stoppedCatchUp?.phaseKey === phaseKey ? engine.stoppedCatchUp.offer : undefined)),
  };
}

/**
 * The waiting screen's facts (usage-limit recovery AC-LIMIT-04): the limit, and how the refused
 * run ended as Needs you would show it, with Full session output's fields.
 */
function waitingView(engine: Engine, phaseKey: string): Snapshot["waiting"] {
  const wait = engine.record.phases[phaseKey]!.wait!;
  const session = engine.sessionRecord(phaseKey, wait.sessionId);
  const run = session?.runs[wait.run];
  const lines = session ? engine.outputLines(session) : [];
  const finalMessage = agentMessage(run);
  return {
    phaseId: judgedKeyFor(engine.record.plan ?? [], phaseKey),
    ...(session ? sessionDetails(engine, phaseKey, session) : {}),
    ...(engine.launchesNewSession(phaseKey) ? { newSession: true as const } : {}),
    since: wait.since,
    limit: limitView(engine, phaseKey, undefined, true),
    sessionId: wait.sessionId,
    stoppedAt: run?.endedAt ?? wait.since,
    ...optional("finalMessage", finalMessage),
    ...optional("exitCode", run?.exitCode),
    ...optional("signal", run?.signal),
    ...optional("lastSkill", session?.lastSkill),
    ...(finalMessage === undefined ? { lastLines: stopExcerpt(lines) } : {}),
    outputLineCount: lines.length,
    ...(engine.checking ? { checking: true as const } : {}),
    model: session?.modelDisplayName ?? "",
    ...optional("effort", session?.effort),
    ...optional("sessionStartedAt", session?.runs[0]?.startedAt),
    ...optional("sessionEndedAt", run?.endedAt),
    ...(session ? { steps: sessionSteps(engine, phaseKey, session) } : {}),
    repositories: labelled(engine, engine.stoppedCommits?.phaseKey === phaseKey ? engine.stoppedCommits.commits : []),
  };
}

/**
 * A usage limit's view from the refused run and the reading the account panel holds; `stop`
 * gives a usage-limit stop's own label when its session can't be read.
 */
function limitView(engine: Engine, phaseKey: string, stop: StopLimit | undefined, waitingScreen: boolean): LimitView {
  const now = engine.clock().getTime();
  const found = engine.refusedRun(phaseKey);
  const refusal = found?.refusal;
  const label = stop?.label ?? refusal?.label ?? "A usage limit";
  const resetsAt = refusal?.resetsAt ?? stop?.resetsAt;
  const view: LimitView = { label, ...optional("resetsAt", resetsAt), resetPassed: resetsAt !== undefined && now >= Date.parse(resetsAt) };
  /** The account and its dated allowances, from a reading taken after the refusal. */
  const readingOf = (agent: string, current: AgentAccount | undefined) => {
    view.allowancesObservation = { observedAt: null, state: "unavailable", reason: `No dated ${agent} usage reading is available after the refusal.` };
    if (!current || Date.parse(current.startedAt) < Date.parse(refusal!.at)) return;
    view.account = { ...optional("email", current.email), ...optional("plan", current.plan), ...optional("error", current.error ?? current.limitsError), at: current.updatedAt };
    const usageAt = current.limitsObservedAt;
    const stale = !!(current.stale || current.limitsStale || current.limitsError || current.error);
    view.allowances = usageAt ? current.limits : [];
    view.allowancesObservation = { observedAt: usageAt ?? null, state: !usageAt ? "unavailable" : stale ? "stale" : "current", reason: current.limitsError ?? current.error ?? (!usageAt ? `Dated ${agent} usage is unavailable.` : stale ? "Usage was retained without a fresh usage reading." : null) };
  };
  // The account the wait watches: a started activity's refused one; one that hasn't started, its current choice's (AC-AGENTS-04).
  const watched = found && engine.waitAgent(phaseKey);
  if (watched === "cursor") {
    view.agentId = "cursor";
    // Cursor's own refusal is waited out to its reset. A choice moved to Cursor since waits for a reading of Cursor's account, never another agent's reset.
    if (engine.waitsForOtherCursor(phaseKey)) { view.label = UNKNOWN_LIMIT_LABEL; delete view.resetsAt; view.resetPassed = false; }
    else if (waitingScreen) view.automaticResume = { label, ...optional("at", resetsAt) };
    readingOf("Cursor", engine.readers.cursor.state.account);
    return view;
  }
  if (found && watched === "antigravity") {
    view.agentId = "antigravity";
    readingOf("Antigravity CLI", engine.readers.antigravity.state.account);
    if (found.session.agentId !== "antigravity" || !refusal) return view;
    // The engine's own schedule: the latest reading after the stop, else the stop's reset; a limit with no reset time is waited out on the 5-minute readings alone.
    const group = found.session.antigravity?.group;
    const latest = engine.readers.antigravity.accountAttempt?.account;
    const reading = latest && Date.parse(latest.startedAt) >= Date.parse(refusal.at) ? latest : undefined;
    if (waitingScreen) view.automaticResume = antigravityWaitSchedule(refusal, reading, group);
    if (!reading || !view.account) return view;
    const { row, blocking } = stoppingAndBlocking(reading, refusal, group);
    if (row?.percent !== undefined) {
      view.account.percent = row.percent;
      if (row.percent >= 100 && row.resetsAt !== undefined && Date.parse(row.resetsAt) > now) view.account.atLimitUntil = row.resetsAt;
    }
    if (waitingScreen && view.resetPassed && blocking) view.blockingLimit = { label: blocking.label, ...optional("resetsAt", blocking.resetsAt) };
    return view;
  }
  if (found && watched === "codex") {
    view.agentId = "codex";
    const release = (found.session.agentId === "codex" && engine.startedSessionOf(phaseKey) ? found.session.codex?.usageRecovery : engine.record.phases[phaseKey]?.codexUsageRecovery ?? found.session.codex?.usageRecovery)?.release;
    if (release) view.recovery = { state: release.state, reason: release.reason };
    readingOf("Codex", engine.readers.codex.state.account);
    return view;
  }
  view.agentId = "claude_code";
  view.allowancesObservation = { observedAt: null, state: "unavailable", reason: "No dated Claude usage reading is available after the refusal." };
  const reading = engine.claude?.account;
  if (waitingScreen && found && refusal) view.automaticResume = automaticResumeSchedule(refusal, reading, found.session.initModel ?? found.session.model);
  if (!found || !refusal || reading === undefined || Date.parse(reading.startedAt) < Date.parse(refusal.at)) return view;
  const usageAt = reading.limitsObservedAt;
  const stale = !!(reading.limitsError || reading.error);
  view.allowances = usageAt ? reading.limits : [];
  view.allowancesObservation = { observedAt: usageAt ?? null, state: !usageAt ? "unavailable" : stale ? "stale" : "current", reason: reading.limitsError ?? reading.error ?? (!usageAt ? "Dated Claude usage is unavailable." : stale ? "Usage was retained without a fresh usage reading." : null) };
  const account: NonNullable<LimitView["account"]> = { ...optional("email", reading.error === undefined ? reading.email : undefined), ...optional("plan", reading.error === undefined ? reading.plan : undefined), ...optional("error", reading.error), at: reading.updatedAt };
  if (reading.error === undefined && reading.limitsError === undefined) {
    const row = limitRow(refusal.rateLimitType, reading.limits);
    if (row !== undefined) {
      account.percent = row.percent;
      if (row.percent >= 100 && row.resetsAt !== undefined && Date.parse(row.resetsAt) > now) account.atLimitUntil = row.resetsAt;
    }
    if (waitingScreen && view.resetPassed) {
      const blocking = blockingRow(reading, refusal, found.session.initModel ?? found.session.model);
      if (blocking !== undefined) view.blockingLimit = { label: blocking.label, ...optional("resetsAt", blocking.resetsAt) };
    }
  }
  view.account = account;
  return view;
}

/**
 * The command that reopens a stopped session in a terminal (AC-STOP-05): `cd <worktree>` then
 * `claude --resume <id>`, the path shown under `~/` and quoted only where the shell needs it.
 * On Windows, the PowerShell form.
 */
export function resumeCommand(worktreePath: string, sessionId: string, platform: NodeJS.Platform = process.platform, conditional = false): string {
  return claudeCommand(worktreePath, `--resume ${sessionId}`, platform, conditional);
}

/** `cd <worktree>` then `claude`, with any arguments: the path quoted as `resumeCommand` gives. */
export function claudeCommand(worktreePath: string, args?: string, platform: NodeJS.Platform = process.platform, conditional = false): string {
  const claude = args === undefined ? "claude" : `claude ${args}`;
  if (platform === "win32") return `cd '${worktreePath.replace(/'/g, "''")}'; ${claude}`;
  const shown = displayPath(worktreePath);
  const quote = (text: string) => (text === "" || /^[A-Za-z0-9_@%+=:,./-]+$/.test(text) ? text : `'${text.replace(/'/g, "'\\''")}'`);
  const path = shown === "~" ? "~" : shown.startsWith("~/") ? `~/${quote(shown.slice(2))}` : quote(shown);
  return `cd ${path}${conditional ? " && " : "\n"}${claude}`;
}

function shellArgument(value: string, platform: NodeJS.Platform): string {
  if (platform === "win32") return `'${value.replaceAll("'", "''")}'`;
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;
}

/** `cd <worktree>` then the Cursor CLI on the session's saved model, resuming its conversation when it has one. */
export function cursorCommand(folder: string, model: string, session?: SessionRecord): string {
  const prefix = claudeCommand(folder, undefined, "darwin").replace(/claude$/, "");
  const args = ["agent", ...cursorModelArguments(model), ...(session?.cursor?.chatId ? ["--resume", session.cursor.chatId] : [])];
  return prefix + args.map(arg => shellArgument(arg, "darwin")).join(" ");
}

export function codexCommand(folder: string, args: string[] = [], platform: NodeJS.Platform = process.platform, codexHome?: string): string {
  const prefix = claudeCommand(folder, undefined, platform).replace(/claude$/, "");
  const home = codexHome ? platform === "win32" ? `$env:CODEX_HOME=${shellArgument(codexHome, platform)}; ` : `CODEX_HOME=${shellArgument(codexHome, platform)} ` : "";
  return `${prefix}${home}codex${args.length ? ` ${args.map(arg => shellArgument(arg, platform)).join(" ")}` : ""}`;
}

export function codexResumeCommand(folder: string, session: SessionRecord, platform: NodeJS.Platform = process.platform): string {
  if (!session.conversation?.threadId) throw new Error("Codex conversation identity is missing.");
  return codexCommand(folder, ["resume", session.conversation.threadId, "--model", session.model, ...(session.effort ? ["-c", `model_reasoning_effort=${JSON.stringify(session.effort)}`] : [])], platform, session.conversation.codexHome);
}

/** `cd <worktree>` then `agy`, with any arguments: a fresh Antigravity CLI session in a terminal. */
export function antigravityCommand(folder: string, args: string[] = [], platform: NodeJS.Platform = process.platform): string {
  const prefix = claudeCommand(folder, undefined, platform).replace(/claude$/, "");
  return `${prefix}agy${args.length ? ` ${args.map(arg => shellArgument(arg, platform)).join(" ")}` : ""}`;
}

/** The arguments that reopen a session's Antigravity CLI conversation on its model: the base model with its effort, as `agy models` lists it. */
export function antigravityResumeArguments(session: SessionRecord): string[] {
  if (!session.antigravity?.conversationId) throw new Error("Antigravity CLI conversation identity is missing.");
  return ["--conversation", session.antigravity.conversationId, "--model", session.effort ? `${session.antigravity.base}-${session.effort}` : session.antigravity.base];
}

/**
 * `cd <worktree> && agy --conversation <id> --model <model with effort>` (Kiln Antigravity CLI, "Take over and hand back").
 *
 *   antigravityResumeCommand("/work/acme-shop", session)  // "cd /work/acme-shop\nagy --conversation 5f0c… --model gemini-4-neon-high"
 */
export function antigravityResumeCommand(folder: string, session: SessionRecord, platform: NodeJS.Platform = process.platform): string {
  return antigravityCommand(folder, antigravityResumeArguments(session), platform);
}

/** Timing is derived from saved runs; historical open runs stop at their last evidence. */
/**
 * When the run last became complete: the later of `completedAt` and the latest after-delivery
 * activity's close; undefined while it is not complete (Kiln After Delivery, "While open").
 */
function completeUntil(engine: Engine): string | undefined {
  const { record } = engine;
  if (!engine.currentlyComplete || !record.completedAt) return undefined;
  const closed = [record.afterDelivery?.merge?.closedAt, ...(record.afterDelivery?.planPushes ?? []).map(push => push.closedAt)].filter((at): at is string => at !== undefined).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  return closed && Date.parse(closed) > Date.parse(record.completedAt) ? closed : record.completedAt;
}

function timingFor(engine: Engine, keys: string[], from?: string, doneAt?: string): Timing | undefined {
  if (!from) return undefined;
  const { runs, running, stoppedAt } = engine.sessionRuns(keys);
  // A session Kiln can't check stops the clock where it was last known to run: neither count goes on (Kiln Run It Again AC-LIVE-01).
  return runTiming(runs, from, doneAt ?? stoppedAt ?? new Date().toISOString(), doneAt || stoppedAt ? undefined : running ? "running" : "waiting");
}

/**
 * The PRD's totals (time totals AC-TOTAL-02): this execution's timing with every earlier
 * execution's running time added in, counted from the first start among them. An execution
 * archived before Kiln saved its running time ends the count; the total starts after it.
 */
function prdTiming(engine: Engine, current: Timing | undefined): { timing: Timing; since: string } | undefined {
  const { record } = engine;
  if (!current || !record.startedAt) return undefined;
  const earlier: ExecutionSummary[] = [];
  for (const row of [...(record.continuation?.executions ?? [])].reverse()) {
    if (row.runningMs === undefined || !row.startedAt) break;
    earlier.unshift(row);
  }
  if (!earlier.length) return { timing: current, since: record.startedAt };
  const since = earlier[0]!.startedAt!;
  const runningMs = current.runningMs + earlier.reduce((sum, row) => sum + row.runningMs!, 0);
  return { timing: { ...current, runningMs, waitingMs: Math.max(0, Date.parse(current.asOf) - Date.parse(since) - runningMs) }, since };
}

/** The feature's timing, and `timingSince` only when the total reaches back past this execution's start. */
function prdTimingFields(total: ReturnType<typeof prdTiming>, startedAt?: string): { timing?: Timing; timingSince?: string } {
  if (!total) return {};
  return { timing: total.timing, ...(total.since !== startedAt ? { timingSince: total.since } : {}) };
}

function phaseViews(engine: Engine, state: FeatureState, includeTiming: boolean): PhaseView[] {
  const { record } = engine;
  const plan = engine.reviewStop === "final" ? engine.shownPlan : record.plan ?? [];
  // Kiln's facts are keyed by the leaf it launched; rows follow the plan as last read.
  const factsByRow = new Map<string, string>();
  for (const key of Object.keys(record.phases)) {
    if (key !== PR_PHASE_KEY && !isPreflightKey(key)) factsByRow.set(judgedKeyFor(plan, key), key);
  }
  const nextLeaf = recordedLeaves(plan).find((leaf) => !effectiveRecordedClosed(record, leaf));
  const multi = engine.multiRepository;
  const rows: PhaseView[] = plan.map((phase) => {
    const base = { id: phase.id, title: phase.title, file: phase.file, finishedByPerson: false, ...optional("attended", phase.attended) };
    if (phase.splitInto !== undefined) return { ...base, state: "split" as const, splitInto: phase.splitInto };
    const key = factsByRow.get(phase.id);
    const facts = key === undefined ? undefined : record.phases[key];
    const session = key === undefined ? undefined : sessionFor(engine, key);
    const view: PhaseView = { ...base, state: "planned" };
    const prdFacts = facts?.repositories[engine.paths.repositoryName];
    if (deliveryEnabled(record) && facts?.stop) view.state = "needs_you";
    else if (deliveryEnabled(record) && facts?.wait) view.state = "waiting";
    else if (deliveryEnabled(record) && underWay(engine, state, key, phase.id)) view.state = "implementing";
    else if (facts?.doneAt) {
      Object.assign(view, { state: "done", doneAt: facts.doneAt, finishedByPerson: facts.finishedByPerson }, optional("pushedSha", prdFacts?.pushedSha));
      if (multi) view.pushedRepositoryCount = Object.values(facts.repositories).filter((repository) => repository.pushedSha !== undefined && repository.pushedSha !== repository.startCommit).length;
    }
    else if (facts?.stop) view.state = "needs_you";
    else if (facts?.wait) view.state = "waiting";
    else if (underWay(engine, state, key, phase.id)) view.state = "implementing";
    else if (phase.closed) view.state = "done";
    else if (key !== undefined && begun(engine, key)) Object.assign(view, begunState(engine, key, "next"));
    else if (state === "paused" && nextLeaf?.id === phase.id) view.state = "next";
    // Asked by the key it was launched under: a phase its session split shows on its first part's row.
    if (key !== undefined && view.state === "implementing") Object.assign(view, unconfirmedField(engine, key));
    const firstSession = key === undefined ? undefined : engine.sessionRecord(key, facts!.sessionIds[0] ?? "");
    const startedAt = firstSession?.runs[0]?.startedAt;
    if (startedAt && session) {
      view.sessionStartedAt = startedAt;
      if (includeTiming) view.timing = timingFor(engine, [key!], startedAt, facts?.doneAt)!;
      // Done records its count and pushed commit; a stopped row has the commits Kiln read for the stop, newest first.
      const read = engine.forPhase(key, () => engine.stoppedCommits);
      const stopped = (view.state === "needs_you" || view.state === "waiting") && read?.phaseKey === key ? read?.commits : undefined;
      const prdStopped = stopped?.find((repository) => repository.name === engine.paths.repositoryName)?.commits;
      view.details = {
        ...sessionDetails(engine, key!, session),
        from: startedAt,
        ...optional("to", facts?.doneAt ?? session.runs.at(-1)?.endedAt),
        model: session.modelDisplayName,
        ...optional("effort", session.effort),
        worktree: displayPath(engine.placeOf(key).prdWorktree),
        branch: engine.placeOf(key).branch,
        ...optional("commitCount", stopped ? (prdStopped?.length ?? 0) : prdFacts?.commitCount),
        ...optional("latestCommit", stopped ? prdStopped?.[0]?.sha : prdFacts?.pushedSha),
        sessionId: session.sessionId,
        ...(multi ? { repositories: repositoryDetails(engine, key!, facts!, stopped) } : {}),
      };
    }
    if (key !== undefined) Object.assign(view, waivedFacts(engine, key, view.state === "done"), optional("workspaceKept", engine.workspaceRefusal(key)));
    // Every leaf shows its tag and what it will run on, runs on or ran on (Kiln Phase Model Tiers AC-TIER-02, AC-PICK-02).
    view.tier = engine.tierOf(phase.id);
    // A phase finished in an earlier execution has no facts in this one: its row reads the retained executions.
    view.model = key === undefined && view.state === "done" ? engine.earlierExecutionModel(phase.id) : rowModel(engine, key ?? phase.id, view.state === "done");
    // What the phase skipped, is skipping or will skip, and any step it ran though asked to skip (AC-SHOW-03).
    const skips = engine.rowSkips(phase.id, key, view.state === "done");
    if (skips) view.skips = skips;
    // A leaf that hasn't started offers Change, and Use the default once changed (AC-PICK-03).
    if (phase.splitInto === undefined) Object.assign(view.model, engine.modelControls(key ?? phase.id, `Phase ${phase.id}`, view.model));
    return view;
  });

  if (recordedLeaves(plan).length > 0 && recordedLeaves(plan).every((leaf) => effectiveRecordedClosed(record, leaf)) && (record.phases[PR_PHASE_KEY]?.sessionIds.length || record.phases[PR_PHASE_KEY]?.stop || record.nextActivityKey === PR_PHASE_KEY && !engine.currentlyComplete || !deliveryEnabled(record) && (record.completionAudits?.policy === "legacy_complete" || record.completedAt))) {
    const facts = record.phases[PR_PHASE_KEY];
    const firstSession = engine.sessionRecord(PR_PHASE_KEY, facts?.sessionIds[0] ?? "");
    const startedAt = firstSession?.runs[0]?.startedAt;
    // Its kind is set here, not only from the activity history, so a pull request session that is next but hasn't launched keeps its Change on the Pull request choice (AC-SPLIT-01).
    const row: PhaseView = { id: PR_PHASE_KEY, kind: "final_delivery", title: deliveryEnabled(record) ? DELIVERY_TITLE : PR_TITLE, file: "pull request session", state: "planned", finishedByPerson: facts?.finishedByPerson ?? false };
    if (engine.finished) Object.assign(row, { state: "done", ...optional("doneAt", facts?.doneAt) });
    else if (facts?.stop) row.state = "needs_you";
    else if (facts?.wait) row.state = "waiting";
    else if (state === "implementing" && engine.current?.phaseKey === PR_PHASE_KEY && engine.underWay(PR_PHASE_KEY)) row.state = "implementing";
    else if (facts?.sessionIds.length) Object.assign(row, begunState(engine, PR_PHASE_KEY, "next"));
    else if (state === "paused") row.state = "next";
    const session = engine.latestSession(PR_PHASE_KEY);
    if (session) row.outputLineCount = engine.outputLines(session).length;
    if (startedAt) {
      row.sessionStartedAt = startedAt;
      if (includeTiming) row.timing = timingFor(engine, [PR_PHASE_KEY], startedAt, facts?.doneAt)!;
      // Its row has no Details (Kiln v1 AC-PR-05) unless its launch decision recorded the fallback's facts, which its phase detail keeps once it stops, waits or finishes (AC-FALLBACK-03),
      // or its session was launched again, which its details record (Kiln Run It Again AC-RETRY-02).
      const details = session && sessionDetails(engine, PR_PHASE_KEY, session);
      if (details && (engine.detailsLaunchRoute(PR_PHASE_KEY) || details.earlierLaunches)) row.details = { ...details, from: startedAt, ...optional("to", facts?.doneAt ?? session.runs.at(-1)?.endedAt), model: session.modelDisplayName, ...optional("effort", session.effort), worktree: displayPath(engine.workingDirectoryOf(session)), branch: record.settings.featureBranch, sessionId: session.sessionId };
    }
    Object.assign(row, waivedFacts(engine, PR_PHASE_KEY, row.state === "done"));
    row.model = rowModel(engine, PR_PHASE_KEY, row.state === "done");
    // The pull request row changes this PRD's Pull request choice while it hasn't started (AC-SPLIT-01).
    Object.assign(row.model, engine.preflightOrPullRequestControls(PR_PHASE_KEY, row.title, row.model));
    rows.push(row);
  }
  const merge = mergeRow(engine, includeTiming);
  if (merge) rows.push(merge);
  const push = planPushRow(engine, includeTiming);
  if (push) {
    // In the build a push led to, the row sits before the first added phase; on the finished page, after the rest.
    const before = push.executionId ? rows.findIndex(row => row.id === push.beforeId) : -1;
    const { beforeId: _before, ...row } = push; void _before;
    if (before >= 0) rows.splice(before, 0, row); else rows.push(row);
  }
  return checkedRows(engine, rows);
}

/**
 * The Push the plan row (Kiln After Delivery AC-MERGE-05): on the finished page while a push is
 * open, and while the acceptance it led to is being prepared; in the build that acceptance
 * activated, Done before the first added phase, read from the archived execution. Never counted
 * among the phases done.
 */
function planPushRow(engine: Engine, includeTiming: boolean): (PhaseView & { beforeId?: string }) | undefined {
  const { record } = engine;
  const current = record.continuation?.acceptances.find(row => row.id === record.continuation?.currentAcceptanceId);
  const latest = latestPlanPush(record);
  const preparing = !!current && current.completedExecutionId === record.executionId && current.state === "preparing";
  if (latest && (!latest.closedAt || preparing && readAcceptance(engine.stateDirectory, current!.id).planPushKey === planPushKey(latest.operationId))) {
    return pushRowFor(engine, record, latest, planPushState(engine, latest).state, includeTiming);
  }
  if (!current || current.completedExecutionId === record.executionId) return undefined;
  const acceptance = readAcceptance(engine.stateDirectory, current.id);
  if (!acceptance.planPushKey) return undefined;
  const archived = engine.historicalExecution(acceptance.completedExecutionId)?.record;
  const push = archived?.afterDelivery?.planPushes?.find(one => planPushKey(one.operationId) === acceptance.planPushKey);
  if (!archived || !push) return undefined;
  return { ...pushRowFor(engine, archived, push, "done", includeTiming, acceptance.completedExecutionId), executionId: acceptance.completedExecutionId, ...optional("beforeId", acceptance.proposal.added[0]?.id) };
}

/** `archivedIn`: the archived execution the push ran in, whose sessions are read as that execution's, never this one's. */
function pushRowFor(engine: Engine, record: Pick<PrdRecord, "phases" | "repositories" | "settings">, push: PlanPushActivity, state: PlanPushView["state"], includeTiming: boolean, archivedIn?: string): PhaseView {
  const key = planPushKey(push.operationId);
  const facts = record.phases[key];
  const ids = facts?.sessionIds ?? [];
  const read = (id: string) => {
    if (!archivedIn) return engine.sessionRecord(key, id);
    const saved = readSessionRecord(engine.stateDirectory, key, id);
    return saved?.executionId === archivedIn ? saved : undefined;
  };
  const session = ids.length ? read(ids.at(-1)!) : undefined;
  const base = record.repositories.find(entry => entry.kind === "prd")?.baseBranch ?? record.settings.baseBranch;
  const checkout = displayPath(engine.record.repository.mainCheckoutPath);
  const pushed = state === "done" || state === "accepting" || push.doneAt !== undefined;
  const line = `${pushed ? "pushed" : state === "running" ? "pushing" : "push"} this PRD’s documents to ${base} from ${checkout}`;
  const row: PhaseView = { id: key, kind: "plan_push", title: PLAN_PUSH_TITLE, file: session ? `${AGENT_NAMES[session.agentId ?? "claude_code"]} · ${session.modelDisplayName} · ${line}` : line,
    state: pushed ? "done" : state === "stopped" ? "needs_you" : state === "waiting" ? "waiting" : state === "interrupted" ? "next" : "implementing", finishedByPerson: false, ...optional("doneAt", push.doneAt), ...(state === "interrupted" && !pushed ? { interrupted: true as const } : {}), ...(state === "unconfirmed" && !archivedIn ? unconfirmedField(engine, key) : {}) };
  const first = ids[0] ? read(ids[0]) : undefined;
  // A push from an archived execution tells its decision from that execution's sessions.
  const started = archivedIn ? ids.map(read).find(one => one?.sessionId === facts?.startedSessionId || one?.firstResponseAt) : undefined;
  if (!archivedIn) row.model = rowModel(engine, key, pushed);
  else if (session) row.model = ranOnView(session, started);
  const from = first?.runs[0]?.startedAt;
  if (session) {
    if (!archivedIn) row.outputLineCount = engine.outputLines(session).length;
    if (from) {
      row.sessionStartedAt = from;
      if (includeTiming) row.timing = archivedIn ? runTiming(session.runs.map(run => ({ startedAt: run.startedAt, ...optional("interruptedAt", run.interruptedAt), endedAt: run.endedAt ?? run.startedAt })), from, push.doneAt ?? from) : timingFor(engine, [key], from, push.doneAt)!;
      row.details = { ...sessionDetails(engine, key, session, read), from, ...optional("to", push.doneAt ?? session.runs.at(-1)?.endedAt), model: session.modelDisplayName, ...optional("effort", session.effort), worktree: displayPath(engine.workingDirectoryOf(session)), branch: base, sessionId: session.sessionId, ...(archivedIn ? launchDecisionView((started ?? session).launch) : {}) };
    }
  }
  return row;
}

/** A push's state (Kiln After Delivery "Interfaces"): done, accepting (past Done, its check not decided), stopped, waiting, interrupted (held at the restart review, or nothing running for it) or running. */
function planPushState(engine: Engine, push: PlanPushActivity): PlanPushView {
  const { record } = engine;
  const key = planPushKey(push.operationId);
  const facts = record.phases[key];
  const session = engine.latestSession(key);
  const state: PlanPushView["state"] = push.closedAt ? "done" : push.doneAt && engine.restartReview?.activityKey !== key ? "accepting" : facts?.stop || record.billing?.hold?.phaseKey === key ? "stopped" : engine.restartReview?.activityKey === key ? "interrupted" : facts?.wait ? "waiting" : engine.underWay(key) ? "running" : "interrupted";
  return { key, ...checkedState(engine, key, state), ...(state === "interrupted" && push.doneAt ? { pushed: true as const } : {}), ...optional("sessionId", session?.sessionId), proposalId: push.proposalId };
}

/** An after-delivery activity's state, `unconfirmed` in place of running while Kiln can't check its session (Kiln Run It Again AC-LIVE-01). */
function checkedState<State extends string>(engine: Engine, key: string, state: State): { state: State | "unconfirmed"; unconfirmed?: UnconfirmedView } {
  const field = state === "running" ? unconfirmedField(engine, key) : {};
  return field.unconfirmed ? { state: "unconfirmed", ...field } : { state };
}

/**
 * The Merge row, after the final pull request row (Kiln After Delivery AC-MERGE-05): never counted
 * among the phases done. Its line names the agent, the model and what it merges.
 */
function mergeRow(engine: Engine, includeTiming: boolean): PhaseView | undefined {
  const { record } = engine;
  const merge = record.afterDelivery?.merge;
  if (!merge) return undefined;
  const facts = record.phases[MERGE_KEY];
  const session = engine.latestSession(MERGE_KEY);
  const view = mergeState(engine)!;
  const pulls = merge.pullRequests.map(pull => record.pullRequests?.find(one => one.repository === pull.repository && one.number === pull.number)).filter(pull => pull !== undefined);
  const what = pulls.map(pull => `${pulls.length > 1 ? `${pull.repository} ` : ""}#${pull.number}`).join(" and ");
  const bases = [...new Set(pulls.map(pull => pull.base))];
  const line = `${view.state === "done" ? "merged" : view.state === "running" ? "merging" : "merge"} ${what}${bases.length === 1 ? ` into ${bases[0]}` : ""}`;
  const row: PhaseView = { id: MERGE_KEY, kind: "merge", title: MERGE_TITLE, file: session ? `${AGENT_NAMES[session.agentId ?? "claude_code"]} · ${session.modelDisplayName} · ${line}` : line, state: view.state === "done" ? "done" : view.state === "stopped" ? "needs_you" : view.state === "waiting" ? "waiting" : view.state === "interrupted" ? "next" : "implementing", finishedByPerson: false, ...optional("doneAt", facts?.doneAt), ...(view.state === "interrupted" ? { interrupted: true as const } : {}), ...(view.unconfirmed ? { unconfirmed: view.unconfirmed } : {}) };
  row.model = rowModel(engine, MERGE_KEY, view.state === "done");
  const first = facts?.sessionIds[0] ? engine.sessionRecord(MERGE_KEY, facts.sessionIds[0]) : undefined;
  const from = first?.runs[0]?.startedAt;
  if (session) {
    row.outputLineCount = engine.outputLines(session).length;
    if (from) {
      row.sessionStartedAt = from;
      if (includeTiming) row.timing = timingFor(engine, [MERGE_KEY], from, facts?.doneAt)!;
      row.details = { ...sessionDetails(engine, MERGE_KEY, session), from, ...optional("to", facts?.doneAt ?? session.runs.at(-1)?.endedAt), model: session.modelDisplayName, ...optional("effort", session.effort), worktree: displayPath(engine.workingDirectoryOf(session)), branch: record.settings.featureBranch, sessionId: session.sessionId };
    }
  }
  return row;
}

/** The merge activity's state (Kiln After Delivery "Interfaces"): done, stopped (a stop or billing hold), waiting, interrupted (held at the restart review, or nothing running for it) or running. */
function mergeState(engine: Engine): MergeView | undefined {
  const { record } = engine;
  const merge = record.afterDelivery?.merge;
  if (!merge) return undefined;
  const facts = record.phases[MERGE_KEY];
  const session = engine.latestSession(MERGE_KEY);
  const state: MergeView["state"] = merge.closedAt ? "done" : facts?.stop || record.billing?.hold?.phaseKey === MERGE_KEY ? "stopped" : engine.restartReview?.activityKey === MERGE_KEY ? "interrupted" : facts?.wait ? "waiting" : engine.underWay(MERGE_KEY) ? "running" : "interrupted";
  return { ...checkedState(engine, MERGE_KEY, state), via: merge.via, ...optional("sessionId", session?.sessionId), ...optional("startedAt", session?.runs[0]?.startedAt), ...optional("doneAt", merge.doneAt), ...optional("summary", merge.summary), pullRequests: merge.pullRequests, folder: displayPath(session ? engine.workingDirectoryOf(session) : engine.sessionFolder) };
}

/** The pull request card's facts (AC-MERGE-01, AC-MERGE-04, AC-MERGE-07, AC-WAIT-02). */
export function afterDeliveryView(engine: Engine): AfterDeliveryView {
  const { record } = engine;
  const state = record.afterDelivery!;
  const offer = mergeOffer(record);
  const control = engine.mergeControl();
  const multi = (record.pullRequests ?? []).length > 1;
  const agent = AGENT_NAMES[engine.forecastAgent(MERGE_KEY)];
  const base = (row: { repository: string; number: number }) => record.pullRequests?.find(pull => pull.repository === row.repository && pull.number === row.number)?.base ?? "";
  const merge = mergeState(engine);
  const offerView: AfterDeliveryView["offer"] = {
    kind: offer.kind, available: control.available, ...optional("reason", control.available ? undefined : control.reason),
    ...(offer.kind === "offered" && control.offered && !control.noEligibleRoute ? { note: mergeNote({ agent, multi, toMerge: offer.toMerge.map(row => ({ repository: row.repository, number: row.number, base: base(row), ordered: !!row.order })), merged: offer.merged }) } : {}),
    // The closed line shows only while no merge activity exists (Display Contract).
    ...(offer.kind === "closed" && !merge ? { line: closedOfferLine({ multi, ...offer }) } : offer.kind === "unreadable" && !merge ? { line: unreadableLine(offer.problem) } : {}),
  };
  return {
    pullRequests: state.pullRequests.map(({ headSha: _head, ...row }) => { void _head; return row; }),
    ...(state.readError ? { readError: { at: state.readError.at, problem: state.readError.problem } } : {}),
    waiting: deliveryWaiting(record) === true,
    offer: offerView,
    ...(offerView.note ? { mergeModel: engine.activityModel(MERGE_KEY, { finished: false }) } : {}),
    planPushModel: engine.activityModel(planPushKey("next"), { finished: false }),
    ...(merge ? { merge } : {}),
    ...optional("autoMerge", state.autoMerge),
    ...(latestPlanPush(record) ? { planPush: planPushState(engine, latestPlanPush(record)!) } : {}),
    ...(baseBranchLines(state.baseBranches, multi).length ? { baseBranches: baseBranchLines(state.baseBranches, multi) } : {}),
  };
}

/**
 * What Documents found shows beside the PRD (AC-START-04), read from the checkout once per
 * `kiln run`, after the start checks passed.
 */
export function documentsFound(
  prdDirectory: string,
  folderName: string,
  plan: PhasePlan,
  found: StartCheckReport["found"] & { repositories: StartCheckReport["repositories"]; namedCount?: number },
  repositoryName: string,
  read: (name: string) => string = (name) => readFileSync(join(prdDirectory, name), "utf8"),
): DocumentsFound {
  const prdFile = `${folderName}-prd.md`;
  const criteria = countPrdCriteria(read(prdFile));
  const leaves = leavesOf(plan);
  return {
    prd: { file: prdFile, criteriaCount: criteria.count, ...optional("firstLabel", criteria.firstLabel), ...optional("lastLabel", criteria.lastLabel) },
    design: { file: found.designFile!, criteriaCited: countDesignCitations(read(found.designFile!), criteria.labels) },
    assumptions: found.assumptionsFile ? { file: found.assumptionsFile, ...countAssumptions(read(found.assumptionsFile)) } : null,
    plan: {
      phaseDocCount: found.phaseDocCount,
      leafCount: leaves.length,
      closedCount: leaves.filter((leaf) => leaf.closed).length,
      phases: plan.phases.map(documentsPhase),
    },
    // One row per document and target: two links from one document to one file (a section link) are one row.
    ...(found.unfollowedLinks?.length ? { unfollowedLinks: found.unfollowedLinks.filter((link, index, all) => all.findIndex(other => other.from === link.from && other.target === link.target) === index).map(link => ({ target: link.target, from: link.from, reason: link.reason })) } : {}),
    checks: [
      { name: "Every phase cites its criteria", passed: true },
      { name: "Dependencies point backward", passed: true },
      ...(found.repositories.length > 0 || (found.namedCount ?? 0) > 0
        ? [
            { name: REPOSITORIES_FOUND, passed: true },
            { name: DOCUMENTS_COMMITTED, passed: true },
          ]
        : [{ name: DOCUMENTS_COMMITTED, passed: true }]),
    ],
  };
}

/**
 * Documents found on a page a reset built (run restart AC-RESET-04, "Start checks on the page"):
 * the documents the start checks could read, the passed checks, and each failed one in `kiln run`'s
 * words. `adoptsCheckout` lets the uncommitted-files check give way for a selection that adopts the
 * checkout `kiln run` was run from (AC-FROM-03 row 6).
 *
 *   startCheckDocuments(prdDirectory, "customer-returns", report, "acme-shop", prdDirectoryFromRoot, false)  // { prd, design, plan, checks, ... }
 */
export function startCheckDocuments(prdDirectory: string, folderName: string, report: StartCheckReport, repositoryName: string, prdDirectoryFromRoot: string, adoptsCheckout: boolean): DocumentsFound {
  const problems = report.problems.filter(problem => !(adoptsCheckout && problem === report.uncommitted));
  const failed = [...report.missingDocuments.map(document => `Missing from ${prdDirectoryFromRoot}/: ${document.name} ${document.description}`), ...problems];
  const read = (name: string) => readFileSync(join(prdDirectory, name), "utf8");
  const prdFile = `${folderName}-prd.md`;
  let criteria: ReturnType<typeof countPrdCriteria> = { count: 0, labels: [] } as unknown as ReturnType<typeof countPrdCriteria>;
  try { criteria = countPrdCriteria(read(prdFile)); } catch { /* A PRD the checks couldn't read is named among the failed checks. */ }
  const readable = (name: string | undefined) => { if (!name) return undefined; try { return read(name); } catch { return undefined; } };
  const design = readable(report.found.designFile);
  const assumptions = readable(report.found.assumptionsFile);
  const plan = report.plan && report.plan.problems.length === 0 ? report.plan : undefined;
  const leaves = plan ? leavesOf(plan) : [];
  // The final review checks its whole worktree and keeps the row it has always had (AC-DIRTY-04).
  const cleanName = report.committed === "worktree" ? report.named.length > 0 ? `Working tree of ${repositoryName} is clean` : "Working tree is clean" : DOCUMENTS_COMMITTED;
  return {
    prd: { file: prdFile, criteriaCount: criteria.count, ...optional("firstLabel", criteria.firstLabel), ...optional("lastLabel", criteria.lastLabel) },
    ...(design !== undefined ? { design: { file: report.found.designFile!, criteriaCited: countDesignCitations(design, criteria.labels) } } : {}),
    assumptions: assumptions !== undefined ? { file: report.found.assumptionsFile!, ...countAssumptions(assumptions) } : null,
    ...(plan ? { plan: { phaseDocCount: report.found.phaseDocCount, leafCount: leaves.length, closedCount: leaves.filter(leaf => leaf.closed).length, phases: plan.phases.map(documentsPhase) } } : {}),
    ...(report.found.unfollowedLinks?.length ? { unfollowedLinks: report.found.unfollowedLinks.filter((link, index, all) => all.findIndex(other => other.from === link.from && other.target === link.target) === index).map(link => ({ target: link.target, from: link.from, reason: link.reason })) } : {}),
    checks: [
      ...(plan ? [{ name: "Every phase cites its criteria", passed: true }, { name: "Dependencies point backward", passed: true }] : []),
      ...(report.named.length > 0 && !report.problems.some(problem => problem.includes("repositor")) ? [{ name: REPOSITORIES_FOUND, passed: true }] : []),
      // Shown only when the check ran and passed: an adopted worktree's uncommitted PRD files are its own rule's to name.
      ...(report.committed === undefined ? [] : [{ name: cleanName, passed: true }]),
      ...failed.map(text => ({ name: text, passed: false, text })),
    ],
    ...(failed.length ? { checksFailed: true as const } : {}),
  };
}

/** Documents found's Start from, as the engine's latest preview read it. */
function startView(engine: Engine, preview: StartPreview, readAtStart: boolean): StartView {
  return {
    from: preview.from,
    bringUpToDate: preview.bringUpToDate,
    previewId: preview.previewId,
    branches: (engine.branchChoices ?? []).map(({ name, available }) => ({ name, available })),
    ...optional("planSource", readAtStart ? preview.planSource : undefined),
    ...(engine.countedAtStart.length ? { countedByHand: engine.countedAtStart } : {}),
    repositories: preview.repositories.map(repository => ({ name: repository.name, hasBranch: repository.hasBranch, ...optional("aheadOfOrigin", repository.aheadOfOrigin), ...optional("pullRequest", repository.pullRequest), ...(repository.worktree ? { worktree: { path: displayPath(repository.worktree.path), adopted: repository.worktree.adopted, ...optional("uncommittedFiles", repository.worktree.uncommittedFiles) } } : {}) })),
    ...optional("workspaceFolder", preview.workspaceFolder === undefined ? undefined : displayPath(preview.workspaceFolder)),
    closedCount: preview.closedCount,
    // The closed marks belong to the plan read at the start commit, so Start at Phase N waits for it too.
    ...optional("startAt", readAtStart ? preview.startAt : undefined),
    ...optional("catchUp", labelledCatchUp(engine, preview.catchUp)),
  };
}

/** What Kiln found, read from the documents at the start commit, with today's checks. */
function gitDocumentsFound(preview: StartPreview, engine: Engine): DocumentsFound {
  const { names, contents, unfollowed } = preview.documents!;
  const folder = engine.paths.folderName;
  const directory = engine.paths.prdDirectoryFromRoot;
  const pick = (bare: string) => names.find(name => name === bare || name === `${folder}-${bare}`);
  const designFile = pick("technical-design.md");
  const assumptionsFile = pick("assumptions.md");
  const read = (name: string) => contents[`${directory}/${name}`] ?? "";
  const repositories = preview.repositories.filter(repository => repository.kind !== "prd").map(repository => ({ name: repository.name, mainCheckoutPath: repository.mainCheckoutPath, github: repository.github }));
  return documentsFound("", folder, preview.plan!, { ...(designFile ? { designFile } : {}), ...(assumptionsFile ? { assumptionsFile } : {}), phaseDocCount: phaseDocumentCount(names, preview.plan), ...(unfollowed.length ? { unfollowedLinks: unfollowed.map(link => ({ ...link, href: link.target })) as unknown as NonNullable<StartCheckReport["found"]["unfollowedLinks"]> } : {}), repositories,
    // Every repository the start commit's plan names counts, found or asked about: with each one asked about, the checks still say how many there are to locate.
    ...(preview.named?.length ? { namedCount: preview.named.length } : {}) }, engine.labelOf(engine.paths.repositoryName), read);
}

/** A catch-up offer with each repository's label beside its name (find repositories anywhere AC-FOLDER-02). */
function labelledCatchUp(engine: Engine, offer: CatchUpOffer | undefined): CatchUpOffer | undefined {
  return offer && { repositories: labelled(engine, offer.repositories) };
}

/** Each repository's commits and latest commit in a phase: what its Done recorded, or what Kiln read for its stop. */

/** Each repository's label beside its name (find repositories anywhere AC-FOLDER-02). */
function labelled<T extends { name: string }>(engine: Engine, list: T[]): (T & { label: string })[] {
  return list.map((one) => ({ ...one, label: engine.labelOf(one.name) }));
}

function repositoryDetails(engine: Engine, key: string, facts: { repositories: Record<string, { startCommit: string; pushedSha?: string; commitCount?: number }> }, stopped: RepositoryCommits[] | undefined): RepositoryDetails[] {
  const rows: RepositoryDetails[] = [];
  const place = engine.placeOf(key);
  for (const entry of place.repositories) {
    const added = entry.kind === "added" && entry.addedInPhase !== undefined ? { addedInPhase: engine.judgedId(entry.addedInPhase) } : {};
    const base = { name: entry.name, label: engine.labelOf(entry.name), ...added, worktree: displayPath(expandHome(entry.worktreePath)), branch: place.branch };
    if (stopped) {
      const commits = stopped.find((repository) => repository.name === entry.name)?.commits ?? [];
      if (commits.length > 0) rows.push({ ...base, commitCount: commits.length, latestCommit: commits[0]!.sha });
      continue;
    }
    const repository = facts.repositories[entry.name];
    if (repository?.pushedSha === undefined || !repository.commitCount) continue;
    rows.push({ ...base, commitCount: repository.commitCount, latestCommit: repository.pushedSha });
  }
  return rows;
}

/** The PRD's repositories as rows: before Start the planned list with its bases and messages, and each row that asks; after it the set-up entries. */
function repositoryRows(engine: Engine, state: FeatureState): RepositoryRow[] {
  const notStarted = state === "not_started";
  const { settings } = engine.record;
  const multi = engine.multiRepository;
  const labels = engine.labelSet();
  const labelOf = (shortName: string, addressPath: string) => labelAmong({ shortName, addressPath }, labels);
  const located = new Map(notStarted ? engine.namedRows.flatMap((row) => (row.found ? [[row.found.name, row.found.located] as const] : [])) : []);
  const repositories = notStarted ? engine.plannedRepositories : engine.setUpRepositories.map((entry) => ({ ...entry, entry }));
  const rows: RepositoryRow[] = repositories.map((repository) => {
    const entry = repository.entry;
    const isPrd = repository.kind === "prd";
    const fixed = !notStarted || entry?.setupCompletedAt !== undefined || (engine.workspaceFixed && entry?.createdBranch !== undefined);
    const message = isPrd ? engine.currentFieldErrors.baseBranch : engine.baseErrors[repository.name];
    const choices = isPrd ? engine.baseBranches : engine.repositoryBaseBranches[repository.name];
    const worktreePath = entry?.setupCompletedAt !== undefined ? expandHome(entry.worktreePath) : isPrd && !multi ? engine.worktreePath : `${expandHome(settings.workspaceFolder)}/${repository.name}`;
    const shortName = repository.shortName ?? entry?.shortName ?? repository.name;
    const how = located.get(repository.name);
    return {
      name: repository.name,
      label: labelOf(shortName, repository.github),
      addressPath: repository.github,
      checkoutFolder: displayPath(expandHome(repository.mainCheckoutPath)),
      ...(how === undefined ? {} : { located: how }),
      github: `github.com/${repository.github}`.toLowerCase(),
      kind: repository.kind,
      ...(entry?.kind === "added" && entry.addedInPhase !== undefined ? { addedInPhase: engine.judgedId(entry.addedInPhase) } : {}),
      baseBranch: baseFor(repository, settings, engine.workspaceFixed),
      ...(notStarted && !fixed ? { ...optional("baseBranches", choices), ...optional("baseCheck", engine.baseCheck) } : {}),
      worktreePath: displayPath(worktreePath),
      fixed,
      fieldErrors: message === undefined ? {} : { baseBranch: message },
    };
  });
  if (!notStarted) return rows;
  // A row that asks sits in plan order among the named repositories (find repositories anywhere AC-ASK-01).
  const order = engine.namedRows.map((row) => row.name);
  // A failing start check on a page a reset built holds each row's question until it passes (AC-ASK-01).
  const held = engine.resetCheckFailing;
  for (const row of engine.locatingRepositories) {
    const question = row.question!;
    const label = labelOf(row.shortName, row.addressPath);
    const asking: RepositoryRow = {
      name: row.name,
      label,
      addressPath: question.repository,
      kind: "named",
      baseBranch: "",
      worktreePath: displayPath(`${expandHome(settings.workspaceFolder)}/${row.name}`),
      fixed: true,
      fieldErrors: {},
      ...(held ? {} : { question: questionView(question, label) }),
    };
    if (!order.includes(row.name)) { rows.push(asking); continue; }
    const before = order.slice(0, order.indexOf(row.name)).reverse().find((name) => rows.some((one) => one.name === name));
    const at = before === undefined ? rows.findIndex((one) => one.kind !== "prd") : rows.findIndex((one) => one.name === before) + 1;
    rows.splice(at === -1 ? rows.length : at, 0, asking);
  }
  return rows;
}

/** A stop's saved questions as the page shows them, each with its label (find repositories anywhere, "Screens"). */
function locateView(engine: Engine, questions: SavedQuestion[] | undefined): NonNullable<Snapshot["needsYou"]>["locate"] {
  if (!questions?.length) return undefined;
  const set = engine.labelSet();
  return questions.map((question) => ({ ...questionView({ ...question }, questionLabel(set, question.repository)), ...optional("phaseFile", question.phaseFile) }));
}

/** A question as the page shows it: folders under `~/`. */
export function questionView(question: Question | SavedQuestion, label: string): QuestionView {
  return {
    kind: question.kind,
    repository: question.repository,
    label,
    searchedFrom: displayPath(question.searchedFrom),
    ...optional("searchedTo", question.searchedTo === undefined ? undefined : displayPath(question.searchedTo)),
    checkouts: question.checkouts.map((checkout) => ({ folder: displayPath(checkout.folder), remote: checkout.remote, pickable: checkout.pickable, ...(checkout.remembered ? { remembered: true as const } : {}) })),
    found: question.found,
    ...optional("field", !("field" in question) || question.field === undefined ? undefined : displayPath(question.field)),
    ...optional("fieldError", "fieldError" in question ? question.fieldError : undefined),
  };
}

/** Labels actual tool invocations or observed remote activity, never a prepared intent. */
function observedDeliveryActivity(engine: Engine, session: SessionRecord, output?: SnapshotReads["output"]): NonNullable<NonNullable<Snapshot["current"]>["deliveryActivity"]> {
  const tool = (output ? output(session) : readOutputLines(engine.stateDirectory, session)).filter(line => line.source === "tool").at(-1);
  if (!tool) return { label: "Implementing" };
  let command = tool.text.replace(/^(?:Bash|Shell) /, "");
  let commands = simpleCommands(command);
  if (commands.length === 1 && ["/bin/zsh", "/bin/bash", "/bin/sh"].includes(commands[0]?.[0] ?? "") && ["-c", "-lc"].includes(commands[0]?.[1] ?? "") && commands[0]?.length === 3) { command = commands[0][2]!; commands = simpleCommands(command); }
  for (const checkpoint of engine.record.developmentDelivery?.checkpoints ?? []) {
    const where = { repository: checkpoint.target.repository, environment: checkpoint.target.environment };
    const polling = commands.some(words => words[0] === "gh" && words[1] === "run" && ["watch", "view", "list"].includes(words[2] ?? ""));
    if (checkpoint.observedActivity && (polling || Date.parse(checkpoint.observedActivity.at) > Date.parse(tool.at))) return { label: checkpoint.observedActivity.kind, ...where };
    if (commands.some(words => words[0] === "gh" && words[1] === "pr" && words[2] === "merge" && words.some(word => word.replace(/^github.com\//, "").toLowerCase() === checkpoint.target.repository.replace(/^github.com\//, "")) && words.includes(checkpoint.headSha))) return { label: "Merging", ...where };
    for (const requirement of checkpoint.requirements) if (requirement.match.kind === "command" && command === requirement.match.invocation.replaceAll("{{mergeRevision}}", checkpoint.merge?.resultSha ?? "{{mergeRevision}}").replaceAll("{{environment}}", checkpoint.target.environment)) return { label: requirement.purpose === "deployment" ? "Deploying" : requirement.purpose === "verification" ? "Verifying" : "Implementing", ...where };
  }
  return { label: "Implementing" };
}

function sessionSteps(engine: Engine, key: string, session: SessionRecord): StepView[] {
  // A preflight session runs build-preflight alone: it has none of a phase's build steps.
  if (isPreflightKey(key)) return [];
  const audit = engine.auditActivity(key);
  if (!audit) return withSkippedSteps(engine, key, stepStates(session.steps, session.agentId, engine.mergesBack(key)));
  return [
    ...(audit.skill && session.lastSkill?.name.endsWith(audit.skill.name) ? [{ name: "Assessment", state: "observed" as const, startedAt: session.lastSkill.at }] : []),
    ...session.steps.filter(s => s.name === "Commit" || s.name === "Push").map(s => ({ ...s, state: "observed" as const })),
    ...(audit.acceptedResult ? [{ name: "Audit result recorded", state: "observed" as const }] : []),
  ];
}

/**
 * A phase's steps with each it skips marked `skipped`, and each that started though the phase was
 * asked to skip it marked `askedToSkip` (Kiln Optional Implementation Steps, "Showing a Skipped
 * Step"). A started phase's record governs; one not yet started skips what is off now.
 */
function withSkippedSteps(engine: Engine, key: string, steps: StepView[]): StepView[] {
  if (activityKeyKind(key) !== "phase" || key === PR_PHASE_KEY) return steps;
  const facts = engine.record.phases[key];
  const asked = engine.phaseStarted(key) ? facts?.steps?.askedToSkip ?? [] : stepsOffOf(engine.record.settings);
  if (!asked.length) return steps;
  const ranAnyway = facts?.steps?.ranAnyway ?? [];
  return steps.map(step => {
    const stored = (Object.keys(STEP_LABELS) as StepName[]).find(name => STEP_LABELS[name] === step.name);
    const optionalStep = stored && optionalStepOf(stored);
    if (!optionalStep || !asked.includes(optionalStep)) return step;
    const started = step.state !== "unreached" && step.state !== "unobserved";
    if (started || ranAnyway.includes(optionalStep)) return { ...step, askedToSkip: true as const };
    return { name: step.name, state: "skipped" as const };
  });
}

function activityViews(engine: Engine, state: FeatureState, phases: PhaseView[], includeTiming: boolean, inspectionStore?: Pick<AuditStore, "read">): PhaseView[] {
  const { record } = engine;
  const rows: PhaseView[] = [];
  const started = new Set<string>();
  const audits = record.completionAudits?.activities ?? [];
  let ledger: ReturnType<typeof personItems> | undefined;
  try { ledger = personItems(engine.stateDirectory, record, Infinity, inspectionStore); } catch (error) { if (inspectionStore) throw error; }
  for (const activity of activityHistory(record, engine.stateDirectory)) {
    if (activity.kind === "requirements") continue; // Presented in the requirements rows, including after a restart.
    if (activity.kind === "implementation" || activity.kind === "final_delivery" || activity.kind === "merge" || activity.kind === "plan_push") {
      const parent = phases.find(r => r.id === activity.key && r.state === "split");
      if (parent && !started.has(parent.id)) { rows.push(parent); started.add(parent.id); }
      const row = phases.find(r => r.id === engine.judgedId(activity.key));
      if (row && !started.has(row.id)) { rows.push({ ...row, activityId: activity.activityId, kind: activity.kind, ...loopFacts(engine, activity.key) }); started.add(row.id); }
      continue;
    }
    if (activity.kind === "preflight") {
      const row = preflightRow(engine, activity.key, state, includeTiming);
      if (row) { rows.push(row); started.add(row.id); }
      continue;
    }
    const audit = engine.auditActivity(activity.key)!;
    // Each audit row is named for what it does (Kiln After Delivery AC-AUDIT-01).
    const nameFacts = auditNameFacts(record, audit); const name = auditName(nameFacts);
    const facts = record.phases[activity.key]; const session = engine.latestSession(activity.key);
    const row: PhaseView = { id: activity.key, activityId: activity.activityId, kind: audit.kind, title: name.title, file: name.line ?? "", ...(nameFacts.fixing ? { fixing: nameFacts.fixing } : {}), round: audit.round, continuationIndex: audit.continuationIndex, ...(facts?.doneAt && !facts.stop && !facts.wait ? { state: "done" as const } : begunState(engine, activity.key, "implementing")), finishedByPerson: facts?.finishedByPerson ?? false, ...optional("doneAt", facts?.doneAt) };
    if (session) {
      const first = facts?.sessionIds[0] ? engine.sessionRecord(activity.key, facts.sessionIds[0]) : undefined;
      const from = first?.runs[0]?.startedAt;
      row.outputLineCount = engine.outputLines(session).length;
      if (from) {
        row.sessionStartedAt = from; if (includeTiming) row.timing = timingFor(engine, [activity.key], from, facts?.doneAt)!;
        row.details = { ...sessionDetails(engine, activity.key, session), from, ...optional("to", facts?.doneAt ?? session.runs.at(-1)?.endedAt), model: session.modelDisplayName, ...optional("effort", session.effort), worktree: displayPath(engine.worktreePath), branch: record.settings.featureBranch, sessionId: session.sessionId, ...optional("commitCount", facts?.repositories[engine.paths.repositoryName]?.commitCount), ...optional("latestCommit", facts?.repositories[engine.paths.repositoryName]?.pushedSha) };
      }
    }
    let waivedResult: AuditWaiverResult | undefined;
    try {
      const store = inspectionStore ?? new AuditStore(engine.stateDirectory);
      const byHand = countedAudit(engine.stateDirectory, audit, store);
      if (byHand) row.byHand = { commit: byHand.commit, committedAt: byHand.committedAt, subject: byHand.subject };
      waivedResult = audit.waivedResult ? store.read<AuditWaiverResult>(audit.waivedResult) : undefined;
      const accepted = acceptedAudit(engine.stateDirectory, audit, store);
      const attempt = accepted?.result ?? (audit.attempts.at(-1) ? store.read<import("../audit/contracts.js").AuditResult>(audit.attempts.at(-1)!) : undefined);
      const report = accepted?.report ?? (!attempt?.refusal && attempt?.reportBytes ? JSON.parse(attempt.reportBytes) as import("../audit/contracts.js").AuditReport : undefined);
      const snapshot = audit.snapshots.at(-1) ? store.read<WorkSnapshot>(audit.snapshots.at(-1)!) : undefined;
      const checks = (facts?.stop?.checks ?? attempt?.checks ?? []).filter(check => check.name !== "Stayed in the workspace").map(check => auditCheckTitle(activity.key, check));
      const repositories = snapshot?.repositories.map(r => ({ name: r.repository, label: engine.labelOf(r.repository), revision: r.head })) ?? [];
      if (report?.schemaVersion === 2) {
        row.audit = { outcome: report.outcome, summary: report.summary, checks, criteria: [], repositories, blockers: report.needsYou.map(item => `${item.problem} ${item.action}`), pendingActions: [] };
        // An audit marked complete with a valid report counts as accepted (AC-ITEM-01), unless Kiln 1.3.0 marked it.
        const counted = accepted || (waivedResult?.reportBytes !== undefined && !audit.itemsUnread);
        if (counted && report.needsYou.length) {
          // Until a later audit has an effective result read for items, every item this one listed is still outstanding.
          row.audit.personItems = { count: report.needsYou.length, waiting: !audits.some(other => other.sequence > audit.sequence && (other.waivedResult && !other.itemsUnread ? store.read<AuditWaiverResult>(other.waivedResult).reportBytes !== undefined : !!other.acceptedResult)) };
        }
        const settledHere = ledger?.settled.filter(item => item.settledByActivityId === audit.activityId) ?? [];
        if (settledHere.length) row.audit.settledItems = settledLines(settledHere).split("\n").map(line => line.slice(2));
      } else {
        // A version-1 result keeps its history: criteria, findings, blockers and human actions.
        row.audit = { ...optional("outcome", report?.outcome), checks, criteria: report?.criteria.map(c => ({ key: c.criterionKey, status: c.deliveryStatus ?? (c.testAssessment && "grade" in c.testAssessment ? c.testAssessment.grade : c.testAssessment?.status) ?? "unresolved", findings: c.findings.map(f => f.missing) })) ?? [], repositories, blockers: report?.blockers.map(b => `${b.problem} ${b.requiredAction}`) ?? [], pendingActions: report?.pendingHumanActions.map(a => a.action) ?? [] };
      }
    } catch (error) { if (inspectionStore) throw error; row.audit = { checks: [{ name: "Audit evidence", passed: false, facts: [(error as Error).message] }], criteria: [], repositories: [], blockers: [(error as Error).message], pendingActions: [] }; }
    Object.assign(row, waivedFacts(engine, activity.key, row.state === "done", waivedResult));
    Object.assign(row, loopFacts(engine, activity.key));
    // An audit counted from work done by hand ran on no model of Kiln's: its row says it was run by hand instead.
    if (!audit.countedResult) {
      row.model = rowModel(engine, activity.key, row.state === "done");
      // A Delivery audit or Test audit row that hasn't started changes this PRD's Audits choice (AC-OTHER-01).
      Object.assign(row.model, engine.modelControls(activity.key, name.title, row.model));
    }
    // A waived audit's checks are its waived completion's, never the refused attempt's (AC-WAIVE-10).
    if (row.audit && row.waivedCompletion) row.audit.checks = row.waivedCompletion.checks;
    rows.push(row); started.add(row.id);
  }
  // Closed-at-start phases have no activity history; show their preserved history before audits.
  const historical = phases.filter(r => !started.has(r.id) && (r.state === "done" || r.state === "split"));
  const pending = phases.filter(r => !started.has(r.id) && r.state !== "done" && r.state !== "split");
  const ordered = [...historical, ...rows, ...pending];
  // A preflight run ahead of an interrupted or waiting activity sits directly above that activity's row.
  for (const preflight of record.preflight?.activities ?? []) {
    if (!preflight.before) continue;
    const at = ordered.findIndex(row => row.id === preflightKeyOf(preflight));
    const target = isPreflightKey(preflight.before) ? undefined : preflight.before.startsWith("audit-") || preflight.before === PR_PHASE_KEY ? preflight.before : engine.judgedId(preflight.before);
    if (at === -1 || target === undefined) continue;
    const [row] = ordered.splice(at, 1);
    const above = ordered.findIndex(one => one.id === target);
    ordered.splice(above === -1 ? at : above, 0, row!);
  }
  return checkedRows(engine, ordered);
}

/**
 * A Preflight row (build preflight "Display Contract"): circle PF, no file line, its session
 * detail as an audit's; Ready, No report or a waiver's pill once finished, with the Found line.
 */
function preflightRow(engine: Engine, key: string, state: FeatureState, includeTiming: boolean): PhaseView | undefined {
  const { record } = engine;
  const activity = engine.preflightActivity(key);
  if (!activity) return undefined;
  const facts = record.phases[key]; const session = engine.latestSession(key);
  const outcome = activity.result?.outcome;
  const found = facts?.doneAt ? preflightFound(outcome) : undefined;
  const row: PhaseView = {
    id: key, activityId: activity.activityId, kind: "preflight", title: PREFLIGHT_TITLE, file: "",
    ...(facts?.doneAt && !facts.stop && !facts.wait ? { state: "done" as const } : begunState(engine, key, "implementing")),
    finishedByPerson: facts?.finishedByPerson ?? false, ...optional("doneAt", facts?.doneAt),
    preflight: { ...optional("outcome", outcome), ...optional("found", found), ...(facts?.doneAt && outcome === "no_report" && activity.result?.reason ? { reason: activity.result.reason } : {}) },
  };
  if (session) {
    const first = facts?.sessionIds[0] ? engine.sessionRecord(key, facts.sessionIds[0]) : undefined;
    const from = first?.runs[0]?.startedAt;
    row.outputLineCount = engine.outputLines(session).length;
    if (from) {
      row.sessionStartedAt = from; if (includeTiming) row.timing = timingFor(engine, [key], from, facts?.doneAt)!;
      row.details = { ...sessionDetails(engine, key, session), from, ...optional("to", facts?.doneAt ?? session.runs.at(-1)?.endedAt), model: session.modelDisplayName, ...optional("effort", session.effort), worktree: displayPath(engine.worktreePath), branch: record.settings.featureBranch, sessionId: session.sessionId };
    }
  }
  Object.assign(row, waivedFacts(engine, key, row.state === "done"));
  row.model = rowModel(engine, key, row.state === "done");
  // The Preflight row changes this PRD's Preflight choice while it hasn't started (AC-SPLIT-01).
  Object.assign(row.model, engine.preflightOrPullRequestControls(key, PREFLIGHT_TITLE, row.model));
  return row;
}

/** A Documents found leaf's model, with Change for one that hasn't started (AC-PICK-02, AC-PICK-03). */
function documentsModel(engine: Engine, phase: { id: string; closed: boolean }): ModelView {
  if (phase.closed && !engine.record.phases[phase.id]) return engine.earlierExecutionModel(phase.id);
  const model = engine.activityModel(phase.id, { finished: phase.closed });
  return { ...model, ...engine.modelControls(phase.id, `Phase ${phase.id}`, model) };
}

/**
 * Where a stopped session's choice came from (Kiln Phase Model Tiers AC-PICK-06, "A choice that
 * can't be used, found at launch"): from its saved decision while the activity hasn't started.
 *
 *   choiceSource(engine, "2", session)  // "The fallback, from the Standard row's Fallback column in Model defaults. Change it in Model defaults."
 */
function choiceSource(engine: Engine, key: string, session: SessionRecord): string | undefined {
  if (!engine.choiceActivity(key)) return undefined;
  const started = engine.startedSessionOf(key);
  if (started) return `Started on ${[AGENT_NAMES[started.agentId ?? "claude_code"], started.modelDisplayName, started.effort].filter(Boolean).join(" · ")}, which it finishes on.`;
  return session.launch ? engine.launchSourceOf(key, session.launch) : undefined;
}

/** A row's model (AC-PICK-02): a launching or running session's recorded choice shows until the activity starts. */
function rowModel(engine: Engine, key: string, finished: boolean): ModelView {
  const own = engine.forPhase(key, () => engine.current);
  const current = own?.phaseKey === key;
  const live = current ? own!.session : undefined;
  return engine.activityModel(key, { finished, liveSession: live, current });
}


/**
 * The planned rows (Kiln Phase Model Tiers, "Planned rows"): in a run underway, after the last
 * row, one for each audit kind the routing still expects and has no open activity of, Delivery
 * audit then Test audit, then the pull request session's until it is allocated. An audit's reads
 * Will run on with the Audits choice, the pull request session's with the Pull request
 * choice (Kiln Preflight and Pull Request Models AC-SPLIT-01); it has no steps, timing or details.
 *
 * Before Start (Kiln Accounts and Usage AC-MODELS-03, MODELS-004; Kiln Cursor CLI and Ordered
 * Fallbacks AC-ROUTE-05) the rows are the audits' and the pull request session's, in the same
 * order: each carries its model with the choices and their standings, and no model controls,
 * since before Start those choices are changed on Model defaults.
 */
function plannedRows(engine: Engine, state: FeatureState, rows: PhaseView[]): PhaseView[] {
  const { record } = engine;
  if (state === "folder_missing") return [];
  // An audit whose limit in force is 0, with no audit of it in this execution, keeps a row saying it is skipped, with no model or Change, through the run and on the finished page (AC-ZERO-03).
  const limits = limitsInForce(record);
  const skippedRows: PhaseView[] = (["delivery_audit", "test_audit"] as const)
    .filter(kind => limitOf(limits, kind === "delivery_audit" ? "delivery" : "test") === 0 && !(record.completionAudits?.activities ?? []).some(activity => activity.kind === kind))
    .map(kind => ({ id: kind === "delivery_audit" ? "planned-delivery-audit" : "planned-test-audit", kind, title: kind === "delivery_audit" ? "Delivery audit" : "Test audit", file: "", state: "planned" as const, plannedActivity: true as const, finishedByPerson: false, skippedByLimit: true as const }));
  if (state === "complete" || engine.finished || record.completedAt) return skippedRows;
  return [...skippedRows, ...plannedAuditRows(engine, state, rows)];
}

const plannedAuditId = (kind: "delivery_audit" | "test_audit") => kind === "delivery_audit" ? "planned-delivery-audit" : "planned-test-audit";

function plannedAuditRows(engine: Engine, state: FeatureState, rows: PhaseView[]): PhaseView[] {
  const { record } = engine;
  const expected = engine.expectedAuditKinds();
  // Each planned audit row says where the Audits choices stand for its own audit (AC-BILL-05).
  const auditModel = (kind: "delivery_audit" | "test_audit") => engine.activityModel(PLANNED_AUDITS_KEY, { finished: false, auditKind: kind });
  if (state === "not_started") {
    const base = (kind: "delivery_audit" | "test_audit") => ({ id: plannedAuditId(kind), kind, title: kind === "delivery_audit" ? "Delivery audit" : "Test audit", file: "", plannedActivity: true as const, finishedByPerson: false });
    return [
      // Those Start will count from work done by hand come first, done (Kiln Pick Up Work Built by Hand AC-HAND-02).
      ...engine.countedAtStart.map(({ kind, ...byHand }) => ({ ...base(kind), state: "done" as const, byHand })),
      ...expected.map(kind => ({ ...base(kind), state: "planned" as const, model: auditModel(kind) })),
      // The pull request session's row says where its Pull request choices stand, as each planned activity's does before Start (AC-ROUTE-05).
      // Delivery is authorized at Start, so before it the title follows the setting Start will authorize from.
      { id: "planned-pull-request", kind: "final_delivery", title: record.settings.developmentDeployments?.enabled ? "Finalize delivery" : "Pull request", file: "", state: "planned" as const, plannedActivity: true as const, finishedByPerson: false, model: engine.activityModel(PR_PHASE_KEY, { finished: false }) },
    ];
  }
  const open = (kind: "delivery_audit" | "test_audit") => (record.completionAudits?.activities ?? []).some(activity => activity.kind === kind && !record.phases[auditKeyOf(activity)]?.doneAt);
  const pullRequest = engine.activityModel(PR_PHASE_KEY, { finished: false });
  const planned: PhaseView[] = [];
  // A planned Delivery audit or Test audit row offers Change, which changes this PRD's Audits choice (AC-OTHER-01); the pull request row's changes its Pull request choice (AC-SPLIT-01).
  const row = (id: string, kind: "delivery_audit" | "test_audit" | "final_delivery", title: string): PhaseView => {
    if (kind === "final_delivery") return { id, kind, title, file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model: { ...pullRequest, ...engine.preflightOrPullRequestControls(PR_PHASE_KEY, title, pullRequest) } };
    const model = auditModel(kind);
    return { id, kind, title, file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model: { ...model, ...engine.modelControls(PLANNED_AUDITS_KEY, title, model) } };
  };
  if (expected.includes("delivery_audit") && !open("delivery_audit")) planned.push(row("planned-delivery-audit", "delivery_audit", "Delivery audit"));
  if (expected.includes("test_audit") && !open("test_audit")) planned.push(row("planned-test-audit", "test_audit", "Test audit"));
  if (!rows.some(one => one.id === PR_PHASE_KEY)) planned.push(row("planned-pull-request", "final_delivery", deliveryEnabled(record) ? "Finalize delivery" : "Pull request"));
  return planned;
}

/**
 * `Snapshot.preflight.planned` (build preflight "Interfaces"): present while the next Start,
 * Continue or Resume would allocate a preflight, or one is due and not yet allocated, and the
 * skill was found. `before` is the row it would sit above, or `end`.
 */
function preflightPlanned(engine: Engine, state: FeatureState, documents?: DocumentsFound): Pick<Snapshot, "preflight"> {
  const { record } = engine;
  if (!engine.readers[engine.forecastAgent(PLANNED_PREFLIGHT_KEY)].state.optionalSkills?.buildPreflight) return {};
  const unallocated = !record.preflight?.activities.some(activity => !record.phases[preflightKeyOf(activity)]?.doneAt);
  const due = !!record.preflight?.due && unallocated;
  const nextStart = state === "not_started"
    || state === "paused" && unallocated && (record.pause.activeSince !== undefined || engine.restartReview !== undefined && !preflightSettled(record))
    || state === "complete" && !!record.completedPlanCheck?.result?.proposal;
  if (!due && !nextStart) return {};
  // The planned Preflight row shows the Preflight choice, as an activity with no start, and offers its Change (Kiln Phase Model Tiers, "The planned Preflight row"; AC-SPLIT-01).
  const planned = engine.activityModel(PLANNED_PREFLIGHT_KEY, { finished: false });
  const model = { ...planned, ...engine.preflightOrPullRequestControls(PLANNED_PREFLIGHT_KEY, PREFLIGHT_TITLE, planned) };
  if (state === "not_started") {
    // An existing branch's own plan says which phases are closed there, not the checkout's.
    const branch = engine.startPreview?.from === "existing" && engine.startPreview.planSource?.kind === "branch" ? engine.startPreview : undefined;
    const phases = branch?.plan ? leavesOf(branch.plan) : documents?.plan?.phases.filter(phase => !phase.splitInto);
    if (!phases) return { preflight: { planned: { before: "end", model } } };
    const leaf = phases.find(phase => !phase.closed)?.id;
    // With every phase closed it sits above the first audit not counted from work done by hand, or last, before the pull request, when both are (Kiln Pick Up Work Built by Hand, its change to AC-PREFLIGHT-08).
    const audit = engine.expectedAuditKinds()[0];
    return { preflight: { planned: { before: leaf ?? (audit ? plannedAuditId(audit) : "end"), model } } };
  }
  if (state === "complete") return { preflight: { planned: { before: "end", model: engine.continuationPreflightModel() } } };
  const next = engine.preflightNextActivity(undefined);
  // An audit Kiln hasn't allocated has no key yet: its planned row's, unless batches of test fixes stand in its place.
  const planRow = next.key === PR_PHASE_KEY && !record.phases[PR_PHASE_KEY]?.sessionIds.length ? "planned-pull-request"
    : next.key ?? (next.title === "Delivery audit" ? plannedAuditId("delivery_audit") : waitingBatches(record) ? "end" : plannedAuditId("test_audit"));
  return { preflight: { planned: { before: planRow, model } } };
}

/**
 * While the requirements run, the planned Preflight row sits just above the build: above the first
 * phase at the final review, and above the Build row on the requirements plan (Kiln Requirements
 * Stages AC-FINAL-04). It runs at Start the build, on the Preflight choice.
 */
function requirementsPreflight(engine: Engine, leaves: { id: string; closed?: boolean }[]): Pick<Snapshot, "preflight"> {
  if (!engine.readers[engine.preflightAgent].state.optionalSkills?.buildPreflight) return {};
  const first = leaves.find(leaf => !leaf.closed)?.id;
  // At a final review with no phase documents there is no build to sit above (AC-FINAL-06).
  if (engine.reviewStop === "final" && !first) return {};
  const before = engine.reviewStop === "final" ? first! : "build";
  const planned = engine.activityModel(PLANNED_PREFLIGHT_KEY, { finished: false });
  return { preflight: { planned: { before, model: { ...planned, ...engine.preflightOrPullRequestControls(PLANNED_PREFLIGHT_KEY, PREFLIGHT_TITLE, planned) } } } };
}

/** The loop an audit row is, with the limit in force (Kiln Deliver When Audit Loops Run Out AC-STOP-05); phase rows and sessions of test fixes carry none. */
function loopFacts(engine: Engine, key: string): Pick<PhaseView, "loops"> {
  const loops = activityLoops(engine, key);
  return loops ? { loops } : {};
}

/** "Phase 3", "Final delivery" or "Delivery audit": an activity's name in a sentence. */
function activityName(engine: Engine, key: string): string {
  if (key === PR_PHASE_KEY) return "Final delivery";
  if (key === RUN_KEY) return engine.titleOf(key);
  if (isPreflightKey(key)) return PREFLIGHT_TITLE;
  // A requirements stage is named by its row title (Kiln Requirements Stages AC-MODEL-06).
  if (activityKeyKind(key) === "requirements") return engine.titleOf(key);
  const audit = key.startsWith("audit-") ? engine.auditActivity(key) : undefined;
  if (audit) return recordedAuditName(engine.record, audit).title;
  return `Phase ${judgedKeyFor(engine.record.plan ?? [], key)}`;
}

function waiverView(engine: Engine, waiver: Waiver): WaiverView {
  return { id: waiver.waiverId, at: waiver.at, activityKey: waiver.activityKey, activity: activityName(engine, waiver.activityKey), effect: waiver.effect, source: waiver.source, checkRun: waiver.checkRun, items: waiver.items };
}

/**
 * A waiver's saved check run as it read once the waiver applied: the rerun's rows, cloned, with
 * the coverage rule run over the waivers up to and including this one, so its own items read
 * Waived and carried ones keep the tag they had (AC-WAIVE-10).
 */
function markedBy(waivers: readonly Waiver[], waiver: Waiver): CheckResult[] {
  const index = waivers.indexOf(waiver);
  return applyWaivers(waivers.slice(0, index + 1), structuredClone(waiver.checks));
}

/**
 * What an activity shows of waivers (AC-WAIVE-04, AC-WAIVE-10, AC-WAIVE-12): its waived
 * completion's check list, read from its own waiver's `checks`, otherwise its `completionChecks`;
 * a `continued` waiver on it once complete counts on it too, while a Continue in normal order
 * waiver, saved before the activity completed, adds no count. An audit completed at once under a
 * readiness waiver shows the carried readiness row from the originating waiver.
 */
function waivedFacts(engine: Engine, key: string, done: boolean, waivedResult?: AuditWaiverResult): Partial<PhaseView> {
  const { record } = engine;
  const facts = record.phases[key];
  const all = record.waivers ?? [];
  const own = facts?.waiverId ? all.find(waiver => waiver.waiverId === facts.waiverId) : undefined;
  const counting = all.filter(waiver => waiver.activityKey === key && (waiver.effect === "completed" || (facts?.doneAt !== undefined && Date.parse(facts.doneAt) <= Date.parse(waiver.at))));
  if (own && !counting.includes(own)) counting.unshift(own);
  const lists: CheckResult[][] = [];
  if (own) lists.push(markedBy(all, own));
  else if (facts?.completionChecks?.length) lists.push(facts.completionChecks);
  const origin = !own && waivedResult ? all.find(waiver => waiver.waiverId === waivedResult.waiverId && waiver.activityKey !== key) : undefined;
  if (origin) lists.push(markedBy(all, origin).filter(check => KNOWN_PROBLEM_CHECKS.includes(check.name) && check.waived));
  for (const waiver of counting) if (waiver !== own) lists.push(markedBy(all, waiver));
  const merged: CheckResult[] = [];
  for (const list of lists) for (const check of list) {
    const at = merged.findIndex(one => one.name === check.name);
    if (at === -1) merged.push(check); else if (check.waived || !check.passed) merged[at] = check;
  }
  const waived = merged.filter(check => check.passed && check.waived).length;
  const warnings: NonNullable<PhaseView["warnings"]> = [];
  if (facts?.waiverWarning?.kind === "plan") warnings.push({ kind: "plan_problem_waived", text: PLAN_WARNING });
  if (facts?.waiverWarning?.kind === "audit") warnings.push({ kind: "audit_problem_waived", text: AUDIT_WARNING });
  if (waivedResult?.report === "none" || own?.audit?.report === "none") warnings.push({ kind: "no_audit_report", text: NO_REPORT_WARNING });
  const views = [...counting, ...(origin ? [origin] : [])].map(waiver => waiverView(engine, waiver));
  return {
    ...(done && waived > 0 ? { waivedChecks: waived, waivedCompletion: { checks: merged, counts: checkCounts(merged) } } : {}),
    ...(views.length ? { waivers: views } : {}),
    ...(warnings.length ? { warnings } : {}),
    ...(facts?.skippedByWaiver && !done ? { skippedByWaiver: true as const } : {}),
  };
}

/** The items at a stop and, on a finished run, **For you**; left out when the audit history cannot be read. */
function personItemFields(engine: Engine, store?: Pick<AuditStore, "read">): Pick<Snapshot, "items" | "delivered"> {
  try {
    const items = engine.stopItems(store); const forYou = engine.deliveredForYou(store);
    const delivered = forYou && { loops: closingAudits(engine.record), forYou, pullRequests: (engine.record.pullRequests ?? []).map(pull => ({ repository: pull.repository, number: pull.number, url: pull.url })) };
    return { ...(items?.length ? { items } : {}), ...(delivered ? { delivered } : {}) };
  } catch (error) { if (store) throw error; return {}; }
}

/** A needed agent's entry in `Snapshot.agents` (Kiln Phase Model Tiers, "Snapshot"). */
export interface AgentView {
  agentId: AgentId;
  agent: string;
  installed: boolean;
  pending: boolean;
  /** The agent the current activity runs on, or else the next one's (AC-AGENTS-03). */
  inUse?: true;
  readinessErrors?: string[];
  neededBy: { activities: string[]; fallbackOnly: boolean };
  /** Each model the agent offers, with the efforts it takes (none for one that takes no effort), for Change's editor. */
  models?: { model?: string; parameters?: import("../models/cursor-choice.js").CursorParameters; launchSpec?: string; value: string; displayName: string; efforts: string[]; defaultEffort?: string; needsAutoMode?: true; /** Antigravity CLI: the pair of limits the picker lists it under (AC-CHOOSE-02). */ group?: import("../agents/antigravity-models.js").AntigravityPlace }[];
  modelListError?: string;
  /** Today's account view, the one the current activity runs on marked in use, and each limit at or above its agent's fallback threshold marked. */
  account?: AgentAccount & { inUse?: true; limits: (AgentAccount["limits"][number] & { overThreshold?: true })[] };
  billing?: BillingView;
  spendingRoutes?: { meter?: { label: string; percent: number; observedAt: string } | undefined; slot?: number; skipped?: string; model: string; activity: string; required: boolean; billing: BillingView }[];
}

/**
 * `settings.models.audits` (AC-OTHER-01): the Audits choice, whether it is this PRD's own, and
 * Change, never limited by an activity's state. While the fallback is used for everything it
 * reads as a row that hasn't started does: its fallback as the choice, with `fallback`, or
 * `noFallback` (AC-WHEN-03). Before Start it lists the audits' choices in order, as a row that hasn't
 * started does (Kiln Home Status and Navigation AC-BILL-05).
 */
export interface AuditsChoiceView extends Pick<ModelView, "choice" | "choices" | "fallbacks" | "claudeCodeMissing" | "substituteSlot" | "savedPrimary" | "problem" | "useDefault" | "fallback" | "noFallback"> {
  changedByYou: boolean;
  change: { available: boolean; reason?: string };
}

/** `settings.models.oneModel` (Kiln Model Modes, "Snapshot"). */
export interface OneModelView { model?: string; parameters?: import("../models/cursor-choice.js").CursorParameters; launchSpec?: string; agentId: AgentId; agent: string; family: string; familyName: string; modelName?: string; effort?: string; problem?: string }

function auditsChoice(engine: Engine): AuditsChoiceView {
  const model = engine.activityModel(PLANNED_AUDITS_KEY, { finished: false });
  const complete = !!engine.record.completedAt;
  return {
    ...optional("choice", model.choice), changedByYou: model.from === "changed",
    ...optional("claudeCodeMissing", model.claudeCodeMissing), ...optional("substituteSlot", model.substituteSlot),
    ...optional("savedPrimary", model.savedPrimary), ...optional("problem", model.problem),
    change: complete ? { available: false, reason: "The run is complete; no activity is left to change." } : { available: true },
    ...(!complete && model.from === "changed" ? { useDefault: true as const } : {}),
    ...optional("fallback", model.fallback), ...optional("fallbacks", model.fallbacks), ...(model.noFallback ? { noFallback: true as const } : {}),
    ...(complete ? {} : optional("choices", model.choices)),
  };
}

/**
 * `settings.models`' source, mode, one model and fallback setting: the settings in force as the
 * files say now. Settings that can't be read show Kiln's choices here, with the fallback never
 * used; every choice taken from them carries the file's reason on its own row.
 */
function settingsInForceView(engine: Engine): Pick<Snapshot["settings"]["models"], "source" | "mode" | "oneModel" | "fallback"> {
  const inForce = engine.settingsInForce;
  const settings = inForce.read.ok ? inForce.read.defaults : shippedDefaults();
  const start = startChoice(engine.modelContext.lists);
  const one = oneModelOf(settings, engine.claudeCodeInstalled, start);
  const resolved = resolveFamily(one, engine.modelContext.lists[one.agentId] ?? { pending: true });
  const oneModel: OneModelView = { ...(one.agentId === "cursor" ? one : {}), agentId: one.agentId, agent: AGENT_NAMES[one.agentId], family: editorKey(one), familyName: familyName(one), ...(resolved.model ? { modelName: resolved.modelName } : {}), ...optional("effort", one.effort), ...optional("problem", resolved.problem) };
  const warning = engine.fallbackWarning();
  const { use, thresholds } = settings.fallback;
  const saved = engine.record.settings.modelChoices;
  const runNames = [saved.kept, saved.audits, saved.preflight, saved.pullRequest, ...Object.values(saved.phases), ...Object.values(saved.stages ?? {})].some(choice => typeof choice === "object" && choice.agentId === "antigravity");
  const antigravityInPlay = namesAntigravity(settings) || runNames;
  return { source: inForce.source, mode: modelModeOf(settings, start), oneModel, fallback: { use, thresholds: everyThreshold(thresholds), enabled: use !== "never", ...(antigravityInPlay ? { antigravityInPlay: true as const } : {}), ...(warning ? { warning } : {}) } };
}

/**
 * `Snapshot.agents` (AC-AGENTS-01 to 03): each installed agent with its model list; each needed one
 * with its readiness, account and billing, the latter at that agent's own latest launch. The
 * current activity's agent, or else the next one's, is in use.
 */
function agentViews(engine: Engine, currentKey: string | undefined): AgentView[] {
  const targets = engine.spendingTargets();
  const needs = engine.neededBy(targets);
  // Limits are marked against their agent's threshold only while the threshold setting is in force (Kiln Model Modes, "Launching").
  const thresholds = engine.fallbackThresholds;
  const inUse = engine.inUseAgent(currentKey);
  const views: AgentView[] = [];
  for (const agentId of AGENT_IDS) {
    const need = needs[agentId];
    const installed = engine.installed(agentId);
    const routes = targets.filter(t => t.agentId === agentId);
    const saved = engine.record.billing?.spending?.decisions.some(d => d.agentId === agentId && !d.withdrawnAt);
    const launched = engine.record.billing?.lastLaunch?.[agentId];
    if (!installed && !need && !routes.length && !saved && !launched) continue;
    const metadata = engine.readers[agentId].state;
    const view: AgentView = { agentId, agent: AGENT_NAMES[agentId], installed, pending: installed && metadata.pending, ...(need && inUse === agentId ? { inUse: true as const } : {}), neededBy: need ?? { activities: [], fallbackOnly: false } };
    if (installed) {
      if (metadata.models) view.models = metadata.models.map(model => ({ ...(model.cursor ? { model: model.cursor.model, parameters: model.cursor.parameters, launchSpec: model.cursor.launchSpec } : {}), value: model.value, displayName: model.displayName, efforts: model.supportsEffort ? [...model.supportedEffortLevels] : [], ...optional("defaultEffort", model.defaultEffort), ...(agentId !== "claude_code" || model.supportsAutoMode ? {} : { needsAutoMode: true as const }), ...(model.antigravity ? { group: model.antigravity.group } : {}) }));
      if (metadata.modelListError) view.modelListError = metadata.modelListError;
    }
    if (need) {
      const problem = installed ? metadata.blockers : [engine.agentProblem(agentId)!];
      if (problem.length) view.readinessErrors = problem;
      if (installed && metadata.account) {
        const threshold = thresholds?.[agentId];
        view.account = { ...metadata.account, ...(inUse === agentId ? { inUse: true as const } : {}), limits: metadata.account.limits.map(limit => threshold !== undefined && limit.percent !== undefined && limit.percent >= threshold ? { ...limit, overThreshold: true as const } : limit) };
      }

    }
    const inspected = engine.billing.forTarget(engine.billingTarget(agentId, ""));
    if (routes.length || saved || launched || inspected.next) {
      view.spendingRoutes = routes.map(t => ({ ...t, ...(agentId === "cursor" ? { meter: engine.cursorUsage(t.model) } : {}), billing: engine.billing.forTarget(engine.billingTarget(agentId, t.model)) }));
      view.billing = view.spendingRoutes[0]?.billing ?? inspected;
    }
    views.push(view);
  }
  return views;
}

/**
 * An earlier execution with each delivery's repository label (find repositories anywhere AC-FOLDER-02).
 * A delivery records Kiln's name, or a development checkpoint's `github.com/<address path>` target.
 */
export function labelledExecution<T extends { deliveries: { repository: string; url: string }[] }>(engine: Engine, row: T): T {
  const nameOf = (repository: string) => repository.toLowerCase().startsWith("github.com/") ? repository.slice("github.com/".length) : repository;
  return { ...row, deliveries: row.deliveries.map((delivery) => ({ ...delivery, label: engine.labelOf(nameOf(delivery.repository)) })) };
}

/** A completed-plan check with each repository's label beside Kiln's name for it, for the page (find repositories anywhere AC-FOLDER-02). */
export function labelledPlanCheck(engine: Engine, check: NonNullable<PrdRecord["completedPlanCheck"]>): NonNullable<PrdRecord["completedPlanCheck"]> {
  const labelled = (result: typeof check.result) => result && {
    ...result,
    ...(result.leaves ? { leaves: result.leaves.map((leaf) => ({ ...leaf, repositories: leaf.repositories.map((repository) => ({ ...repository, label: engine.labelOf(repository.repository) })) })) } : {}),
    ...(result.startFrom ? { startFrom: { ...result.startFrom, choices: result.startFrom.choices.map(choice => "branch" in choice && choice.worktree ? { ...choice, worktree: displayPath(choice.worktree) } : choice) } } : {}),
    ...(result.proposal ? { proposal: { ...result.proposal, preparation: result.proposal.preparation.map((binding) => ({ ...binding, label: engine.labelOf(binding.repository) })) } } : {}),
  };
  return { ...check, ...(check.result ? { result: labelled(check.result)! } : {}), ...(check.earlierResult ? { earlierResult: labelled(check.earlierResult)! } : {}) };
}

/** The header's location until the PRD's folder exists (technical design, "Location label"). */
function locationLabel(record: Engine["record"]): Snapshot["feature"]["location"] {
  const origin = record.origin;
  if (!origin || record.prdDirectory || origin.kind === "prd") return undefined;
  if (origin.kind === "planned_prd" && origin.initiative) return { kind: "planned_prd", initiative: `${origin.initiative.path}/`, prd: origin.path.slice(origin.path.lastIndexOf("/") + 1) };
  return { kind: "source_material", folder: `${origin.path}/` };
}

/** The Pause card's state: today's two flags, and in a parallel run the run's Pause now and the After label (Kiln Parallel Phases, "Pausing"). */
function pauseView(engine: Engine): Snapshot["pause"] {
  const { record } = engine;
  const run = engine.runPauseView();
  const offer = engine.runPauseApplies && !run ? engine.runPauseControl() : undefined;
  return {
    pending: record.pause.requestedAt !== undefined && record.pause.activeSince === undefined, active: record.pause.activeSince !== undefined,
    ...(engine.severalInProgress ? { afterLabel: "Pause after these phases" } : {}),
    ...(offer || run ? { after: afterControl(engine, record.pause.requestedAt !== undefined ? "cancel-pause" : "request-pause") } : {}),
    ...(offer ? { runOffer: { available: offer.available, ...optional("reason", offer.reason ?? undefined), targets: engine.runPauseTargetsSeen() } } : {}),
    ...optional("run", run),
  };
}

/** Whether Pause after, or its Cancel, is offered now, as the run's Pause card shows it. */
function afterControl(engine: Engine, name: "request-pause" | "cancel-pause"): { available: boolean; reason?: string } {
  const control = engine.controlView().controls.find(one => one.name === name);
  return control?.available ? { available: true } : { available: false, ...optional("reason", control?.reason ?? undefined) };
}

/** A repository branch Allow early merges names: the repository's label, its GitHub identity and its base. */
export interface EarlyMergeBranch { label: string; repository: string; baseBranch: string }
/**
 * The settings' Allow early merges after Start (Kiln Development Deployments AC-PERMIT-04). `on` is the switch: a
 * change waiting for the next session when there is one, else whether a grant is in force. `pending` says a change
 * waits. `targets` are what switching it on now would cover, as its confirmation names them, and `covered` the
 * repository branches in force.
 */
export interface EarlyMergesView { on: boolean; pending: boolean; targets: EarlyMergeBranch[]; covered: EarlyMergeBranch[] }

/**
 * Auto merge when done (Kiln After Delivery AC-MERGE-10): the switch, whether it can still change
 * (until the pull request opens, MERGE-004) and why not, and, until then, what the merge would run on.
 */
/** With several repositories, `bases` names each one's base branch, as switching it on asks (AC-MERGE-10). */
export interface AutoMergeView { on: boolean; canChange: boolean; reason?: string; mergeModel?: ModelView; bases?: { label: string; baseBranch: string }[] }

function autoMergeView(engine: Engine): AutoMergeView {
  const { record } = engine;
  const on = record.settings.autoMerge === true;
  if (record.completedAt !== undefined) return { on, canChange: false, reason: "The pull request is open, so this is fixed." };
  const repositories = engine.setUpRepositories;
  return { on, canChange: true, mergeModel: engine.activityModel(MERGE_KEY, { finished: false }), ...(repositories.length > 1 ? { bases: repositories.map(repo => ({ label: engine.labelOf(repo.name), baseBranch: repo.baseBranch })) } : {}) };
}

function earlyMergesView(engine: Engine): EarlyMergesView | undefined {
  const { record } = engine;
  const authority = record.developmentAuthorization;
  if (record.startedAt === undefined || !authority) return undefined;
  const branch = (target: MergeTarget): EarlyMergeBranch => {
    const repo = record.repositories.find(one => `github.com/${one.github}`.toLowerCase() === target.repository && one.baseBranch === target.baseBranch);
    return { label: repo ? engine.labelOf(repo.name) : target.repository.replace(/^github\.com\//, ""), repository: target.repository, baseBranch: target.baseBranch };
  };
  const inForce = authority.grants.length > 0;
  const requested = authority.requested;
  // The engine keeps a request only while it would change something, so a request is a change still waiting.
  return {
    on: requested ? requested.enabled : inForce,
    pending: requested !== undefined,
    targets: engine.earlyMergeTargets().map(branch),
    covered: authority.grants.map(grant => branch(grant.target)),
  };
}
