import { writtenDirectory } from "../requirements/run-path.js";
import { withoutDocumentLabel } from "../requirements/source-title.js";
import { assertPreparationState } from "../engine/preparation-state.js";
import { assertContinuationState } from "../engine/continuation-state.js";
import { liveControlProblem, migrateLiveControl } from "../live/holds.js";
import { assertBillingState, newBillingState, type BillingHold, type BillingState } from "../billing/authority.js";
import type { BillingSummary } from "../billing/inspection.js";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { normalizeTarget, assertDevelopmentState, emptyDevelopmentLedger, restrictedAuthorization, type DevelopmentSettings, type DevelopmentAuthorization, type DevelopmentLedger, deliveryOwner, recoveryOwners } from "./development-delivery.js";
// The PRD record and session records Kiln keeps on disk (technical design, "Kiln's State on
// Disk"). Git and the phase documents stay the record of what is done; these remember
// settings, sessions, stops and the facts shown for finished work. Schema 2 keeps every
// per-repository fact per repository (multi-repo technical design, "Data Models"); schema 3
// adds a run the person asked Kiln to resume, with their note, the wait for a usage limit and the
// "Resume after a usage limit" setting (usage-limit recovery technical design, "Data Models").

import type { CodexAudit } from "../session/codex-evidence.js";
import { dirname, join } from "node:path";
import { writeDurableMetadata } from "../control/durable-file.js";
import { readJson, writeJsonAtomically } from "./state-files.js";
import type { AuditState } from "../audit/contracts.js";
import { AuditStore } from "../audit/storage.js";
import { assertPreflightState, type PreflightActivity } from "../engine/preflight.js";
import { MERGE_KEY, preflightKey } from "./activity-keys.js";
import type { ModelChoice } from "../models/model-defaults.js";
import { migrateModelChoices, migratePreflightPrChoice, splitPreflightPrChoice, assertModelChoices } from "../models/keep.js";
import { assertPhaseSteps, assertStepsOff, type OptionalStep, type PhaseSteps } from "./optional-steps.js";
import { assertAuditLoopSettings, assertLedger, defaultLoopSettings, loopSettings, rebuiltLedger, type AuditLoopLedger, type AuditLoopSettings } from "./audit-loops.js";
import { SAVABLE_ROWS, savableValue, type SavableRowKey } from "../engine/setting-rows.js";
import { assertRowsOver, type ModelRowsOver } from "../models/rows-over.js";
import { SHIPPED_SETTINGS } from "./settings-defaults.js";

import { isParallelMaximum, phasesRunOf, type PhasesRunChoice, type PhasesRunSetting, type ParallelMaximum } from "./phases-run.js";
import type { PhaseWaits } from "../plan/parallel-dependencies.js";
import type { RunsAlone } from "../engine/phase-schedule.js";
import type { RequirementsOrigin, RequirementsState } from "../requirements/stages.js";

// Schema 29 had two meanings on two branches, Cursor CLI's agent and Kiln Requirements Stages' records; schema 30 reads both.
// Schema 34: a PRD's model choices can name Antigravity CLI, which an older Kiln can't read (Kiln Antigravity CLI, "Data Models").
// Schema 35: a PRD's Phases run setting and a run's holds per phase, which an older Kiln can't read (Kiln Parallel Phases, "Data Models").
// Schema 36: the bar's furthest position, the requirements rows done before Kiln, and a PRD's own settings and the models of work that is over (Kiln Follow Your Run UI, "Data Models").
// Schema 37: a run's place in a series of launches, what it knows of its handoff, and why it failed (Kiln Run It Again, "Data Models").
// Schema 38: the repositories the final review listed and the base branch chosen for each, which an older Kiln would leave out of the build (Kiln Start the Build Repositories, "Data Models").
export const SCHEMA_VERSION = 38;

export type Effort = string;
import { AGENT_IDS, type AgentId } from "./agent-ids.js";
export { AGENT_IDS, AGENT_NAMES, type AgentId } from "./agent-ids.js";
export interface AgentChoice { model: string; effort?: string }
export type { ModelChoice } from "../models/model-defaults.js";
export const EFFORT_LEVELS: Effort[] = ["low", "medium", "high", "xhigh", "max"];

export interface Settings {
  /** Absent means One at a time, including records saved before schema 35. */
  phasesRun?: PhasesRunSetting;
  developmentDeployments?: DevelopmentSettings;
  /** The folder every worktree of a multi-repository PRD is made in, `<workspace folder>/<name>`. */
  workspaceFolder: string;
  /** The PRD's repository's worktree for a one-repository PRD (v1's field). */
  worktreePath: string;
  featureBranch: string;
  /** The PRD's repository's base. */
  baseBranch: string;
  /** The other repositories' bases, by name; never keyed by the PRD's repository's name. */
  bases: Record<string, string>;
  /** Each activity's model choice where the person set one, and a choice kept from before schema 27 (Kiln Phase Model Tiers, "Data Models"). */
  modelChoices: ModelChoices;
  waitAtEarlyReview?: boolean;
  keepAwake: boolean;
  /** Wait out a usage limit and resume by itself (usage-limit recovery AC-AUTO-04). */
  resumeAfterUsageLimit: boolean;
  /** Max delivery audit loops and Max test audit loops (Kiln Deliver When Audit Loops Run Out AC-CHOICE-01). */
  auditLoops?: AuditLoopSettings;
  /** The optional steps turned off for this PRD; absent or empty, every step is on (Kiln Optional Implementation Steps AC-STEPS-02). */
  stepsOff?: OptionalStep[];
  /** Auto merge when done (Kiln After Delivery AC-MERGE-10); absent is off. */
  autoMerge?: boolean;
}

/**
 * A PRD's model choices (Kiln Phase Model Tiers, "Resolving a Choice"; Kiln Model Modes, "Data
 * Models"): a phase's own entry, by phase id; the PRD's Audits entry, for every audit; its
 * Preflight entry, for the preflight, and its Pull request entry, for the pull request session,
 * the merge and the plan push (Kiln Preflight and Pull Request Models AC-SPLIT-01); and `kept`, the one choice a PRD saved before schema 27 keeps
 * (AC-KEEP-02), written only by the migration. `"default"` is Use the default over a kept choice.
 */
export interface ModelChoices {
  stages?: Record<string, ModelChoice | "default">;
  phases: Record<string, ModelChoice | "default">;
  audits?: ModelChoice | "default";
  preflight?: ModelChoice | "default";
  pullRequest?: ModelChoice | "default";
  kept?: ModelChoice;
}

/** A record's settings, with model choices in place, as the new-record path and the migration leave them. */
export function agentSettings(settings: Omit<Settings, "modelChoices"> & { modelChoices?: ModelChoices }): Settings {
  return { ...settings, modelChoices: settings.modelChoices ?? { phases: {} } };
}

export function assertAgent(agent: unknown): asserts agent is AgentId {
  if (!(AGENT_IDS as readonly unknown[]).includes(agent)) throw new NewerSchemaError(`Unknown Kiln agent: ${String(agent)}. Update Kiln.`);
}

/** `preflight`: a preflight that reported items stops on its key (build preflight "The Preflight Stop"). */
/** `merge_check`: a merge session ended with a pull request GitHub does not show merged (Kiln After Delivery AC-MERGE-06). */
/** `plan_push_check`: a push session ended with the plan not in the remote base branch (AC-BACK-05). */
export type StopKind = "billing" | "done_check" | "pull_request_check" | "not_resumable" | "plan" | "selection" | "loop_limit" | "preflight" | "merge_check" | "plan_push_check";

export interface CheckResult {
  name: string;
  passed: boolean;
  /** One per fact; each names its repository when the PRD has more than one (AC-CHECK-02). */
  facts: string[];
  /** Every failing item, one per failing fact line (waivers AC-WAIVE-11); absent or empty when passed. */
  items?: import("../engine/waivers.js").CheckItem[];
  /** Passed only because a waiver covers every failing item (AC-WAIVE-09); shows as Waived, never Passed. */
  waived?: true;
  /** The row reports why the activity stopped, not what its work satisfies (run restart AC-CASE-03, schema 21). */
  reason?: true;
}

/**
 * The rows that report why an activity stopped rather than what its work satisfies (run restart
 * "Nothing to check yet"): set where each row is made, and by name on a stop saved before schema 21.
 */
export const REASON_CHECK_NAMES = ["Claude recovery", "Codex recovery", "Recovered conversation", "Codex process cleanup and dispatch", "Billing approval", "Agent selection and readiness", "Codex launch settings", "Preparation permissions", "Completion audit readiness", "Phase plan reads", "Feature branch current", "Phase workspace ready", "Prerequisite preparation", "Preparation recovery", "Prepared checkpoint"];

/** Marks each row a stop's reason by its name (run restart AC-CASE-03). */
export function markReasonRows(checks: CheckResult[]): CheckResult[] {
  for (const check of checks) if (REASON_CHECK_NAMES.includes(check.name)) check.reason = true;
  return checks;
}

/** The identity of a stop's latest check run (waivers "Check Runs"): Mark complete is offered on a finished recheck only. */
export interface CheckRun {
  id: string;
  at: string;
  origin: "stop" | "recheck";
  finished: boolean;
  /** Set on a finished recheck that found the same things missing as the check before it. */
  unchanged?: true;
  /** Who asked for it (Kiln Follow Your Run UI AC-WAIVE-01); absent on a check recorded before that change, which counts as Kiln's. */
  askedBy?: "person" | "kiln";
  /** Why it couldn't finish; absent when it finished, was cut short by an exit, or never looked because another stop stands ahead. */
  unfinishedReason?: string;
  /** Set when an unfinished check leaves nothing to go on with, so going on without a fix isn't offered: none of the phase plan could be read, or the feature branch couldn't be brought current. */
  nothingToGoOnWith?: "plan" | "branch";
}

export interface PhaseStop {
  kind: StopKind;
  at: string;
  checks: CheckResult[];
  checkedAt: string;
  /**
   * Set when an interrupted session's check found work outside the workspace, so Kiln stopped
   * instead of resuming it (multi-repo AC-OUTSIDE-04): when it was interrupted, and whether that
   * time is its last output because Kiln recorded none.
   */
  interrupted?: { at: string; atIsLastOutput: boolean };
  /** The stopped run was refused by a usage limit (usage-limit recovery AC-LIMIT-01 to 03). */
  limit?: StopLimit;
  /** The latest check run of this stop (schema 19). */
  run?: CheckRun;
  /** The rows came from a finished check since the stop that ran the activity's completion checks (checks at a stop AC-STOPCHECK-03). */
  rowsAreCompletionChecks?: true;
  /** A `loop_limit` stop saved by Kiln 1.3.0 kept which loops ran out; it is read only so the record loads (technical design, "Upgrade"). */
  loop?: { kind: "delivery" | "test"; reason: string; heldAuditKey: string };
  /**
   * The hold stop only (Kiln Deliver When Audit Loops Run Out, "The hold stop"): what Continue anyway
   * would lead to, read at its latest Check again, `complete` when the pull request precheck would
   * complete the run with no pull request session.
   */
  holdLeadsTo?: "pull_request_session" | "complete";
  /** Each question the stop asks about a repository Kiln couldn't place (find repositories anywhere AC-ASK-07; schema 26). */
  locate?: SavedQuestion[];
  /**
   * A step Kiln takes itself that failed after the session reported its work finished and everything
   * was committed: its push of the feature branch, with what Git said (Kiln Home Status and Navigation
   * AC-WHY-01, "Why Kiln Stopped"). Absent on every stop written before it, which keeps today's heading.
   */
  ownStep?: OwnStep;
  /**
   * A plan stop recorded because the plan didn't read (Kiln Parallel Phases, "Data Models"), so a
   * change to In parallel can make it the run's stop. Absent on a setup stop and on older records.
   */
  planRead?: true;
  /**
   * The usage wait this stop took the place of while Kiln couldn't tell whether the session's process
   * was still running, waited on again once it can (Kiln Run It Again, "A process Kiln leaves alone").
   */
  heldWait?: PhaseWait;
  /** A plan stop over a repository the phase names and Kiln couldn't add, while the plan itself reads: the phase's own, never the run's (Kiln Follow Your Run UI AC-STOP-03). */
  repository?: true;
  /** What the session asked the person, when the run whose end this stop records asked something (Kiln Follow Your Run UI AC-STOP-01). */
  question?: string;
}

/** Kiln's own step that stopped a requirements stage. */
export interface OwnStep { step: "push"; detail: string }

/**
 * A question a stop saves whole (find repositories anywhere, "Data Models"): `phaseFile` on the
 * plan stop's question, absent on one from a session's request. The label is worked out each time
 * it is shown and a field message belongs to one answer, so neither is saved.
 */
export interface SavedQuestion {
  kind: "where" | "which";
  /** The address path, as the plan or the session's request writes it. */
  repository: string;
  searchedFrom: string;
  searchedTo?: string;
  checkouts: { folder: string; remote: string; pickable: boolean; remembered?: true }[];
  found: number;
  phaseFile?: string;
}

/** A usage limit's facts on a stop: `refusedAgainAt` when Kiln's own resume was refused again (AC-AUTO-05). */
export interface StopLimit {
  rateLimitType?: string;
  label: string;
  resetsAt?: string;
  refusedAgainAt?: string;
}

/**
 * A phase waiting out a usage limit (usage-limit recovery AC-AUTO-01): the refused session and
 * run (its index), and the check that failed when the wait started or restarted.
 */
export interface PhaseWait {
  since: string;
  sessionId: string;
  run: number;
  checks: CheckResult[];
  checkedAt: string;
}

/** The account a reading or run belongs to: two are the same when both match. */
export interface AccountIdentity {
  email?: string;
  orgId?: string;
}

/**
 * A run Claude Code's usage limit refused (usage-limit recovery "Recognizing a Usage Limit"):
 * the refusal's type, its label, its reset (ISO), when it arrived, and the account of the first
 * reading after it that was signed in.
 */
export interface LimitRefusal {
  agentId?: AgentId;
  codex?: { code: "usageLimitExceeded"; accountId?: string; model: string };
  rateLimitType?: string;
  label: string;
  resetsAt?: string;
  at: string;
  account?: AccountIdentity;
  /**
   * Antigravity CLI's own quota message made this stop, while its usage report still showed a little
   * left; `percent` is what the named limit read then (Kiln Antigravity CLI, "Reaching a Limit During Work").
   */
  reported?: { percent?: number };
}

/** A phase's facts in one repository: where its commits start, and what its Done recorded. */
export interface RepositoryPhaseFacts {
  startCommit: string;
  pushedSha?: string;
  /** The feature head when this repository's uncommitted or unpushed work was waived, in place of `pushedSha` (AC-WAIVE-09). */
  waivedHead?: string;
  commitCount?: number;
  /** A parallel phase's own worktree of this repository (Kiln Parallel Phases, "Data Models"); absent when it works in the PRD's. */
  worktreePath?: string;
}

/**
 * A workspace Kiln made for one phase (Kiln Parallel Phases, "Data Models"). Without `startedAt` it
 * is a prepared workspace no session has run in.
 *
 *   { workspaceFolder: "/work/.worktrees/gift-cards-phase-2", branch: "wt/gift-cards-phase-2", startedAt: "2026-12-16T14:00:00.000Z", executionId: "…" }
 */
export interface ParallelWorkspace {
  workspaceFolder: string;
  branch: string;
  /** Its first dispatch, which makes the phase a parallel phase for the life of the record. */
  startedAt?: string;
  /** The execution that dispatched it: only the current execution's phases make the run a parallel one. */
  executionId?: string;
  removedAt?: string;
  /** A removal Git or Kiln refused; `repository` is absent when what was left is the folder. */
  removalRefused?: { at: string; repository?: string; message: string };
}

export interface PhaseFacts {
  completedByOperation?: string;
  sessionIds: string[];
  /** The session whose first model response started this activity (Kiln Phase Model Tiers, "When an Activity Starts"); only ever added. */
  startedSessionId?: string;
  /**
   * While the activity hasn't started, Codex's one-automatic-attempt record (Kiln Phase Model
   * Tiers, "A Wait Before the Start"): a session's `codex.usageRecovery` shape, its fingerprint
   * leaving out the conversation. Removed when the activity starts.
   */
  codexUsageRecovery?: CodexUsageRecovery;
  /** The decision of the activity's latest launch when it stopped or was held before a session was created, so a restart keeps it (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04). Removed when a later launch passes its checks. */
  unlaunchedRoute?: NonNullable<SessionRecord["launch"]>;
  doneAt?: string;
  finishedByPerson: boolean;
  stop?: PhaseStop;
  /** A session's requests for a repository Kiln would ask about, once per address path (find repositories anywhere AC-SESSION-01). */
  repositoryRequests?: { addressPath: string; at: string }[];
  /** Waiting for usage (usage-limit recovery AC-AUTO-01); never beside `stop`. */
  wait?: PhaseWait;
  /** Each usage limit it waited out: the run it refused and, when the wait became a stop for the person, when (Kiln Follow Your Run UI AC-SESSION-01). */
  usageWaits?: { sessionId: string; run: number; until?: string }[];
  /** By repository name. */
  repositories: Record<string, RepositoryPhaseFacts>;
  /** The workspace Kiln made for this phase (Kiln Parallel Phases AC-TREE-01). */
  parallel?: ParallelWorkspace;
  /** Where the schedule decided this phase works, while it holds its place; absent reads as the PRD's worktree. */
  worksIn?: "prd_worktree" | "own_workspace";
  /** The waiver this activity was marked complete on (AC-WAIVE-08). */
  waiverId?: string;
  /**
   * An implementation phase's skip request, written once before its first prompt while it has no
   * session, and the steps a session ran though asked to skip them (Kiln Optional Implementation
   * Steps, "Data Models"). Absent with a session: launched before that change, asked nothing.
   */
  steps?: PhaseSteps;
  /** The completing check run, kept when any check in it was met only by a carried waiver (AC-WAIVE-10). */
  completionChecks?: CheckResult[];
  /** Skipped under a waived plan problem: the waiver that covered it (AC-WAIVE-04). */
  skippedByWaiver?: string;
  /** Reached or skipped under a waived plan or audit-readiness problem (AC-WAIVE-04). */
  waiverWarning?: { kind: "plan" | "audit"; waiverId: string };
  /** @deprecated Legacy confinement facts, discarded when saved records are loaded. */
  outsideConfirmations?: { at: string }[];
  /** @deprecated Legacy confinement facts, discarded when saved records are loaded. */
  codexAudits?: Record<string, CodexAudit>;
  /** @deprecated Legacy confinement facts, discarded when saved records are loaded. */
  codexConfirmations?: { at: string; fingerprints: Record<string, string>; uncertaintyFingerprints?: Record<string, string> }[];
}

export interface PullRequestFacts {
  /** The repository's name, as the PRD's repositories list it. */
  repository: string;
  number: number;
  title: string;
  url: string;
  head: string;
  base: string;
  commits: number;
  additions: number;
  deletions: number;
}

/** Verified historical introduction of recorded PRD work, independent of completion. */
export interface DeliveryEvent {
  kind: "pull_request" | "merge";
  repository: string;
  commit: string;
  number?: number;
  title: string;
  target: string;
  url: string;
  workCommits: string[];
  broader: boolean;
  /** GitHub merge time for PRs; Git committer time for bare merges. Older records may lack it. */
  occurredAt?: string;
}
export interface DeliveryHistory {
  checkedAt: string;
  repositories: { repository: string; workCommitCount: number; unattributedCommitCount: number; events: DeliveryEvent[]; problems: string[] }[];
}

/** Exact feature commit already contained in the live intended base; no PR is fabricated. */
export interface MergedBranchFacts {
  repository: string;
  head: string;
  base: string;
  featureCommit: string;
  baseCommit: string;
  url: string;
}

export interface RecordedPlanPhase {
  id: string;
  title: string;
  file: string;
  splitInto?: string[];
  closed: boolean;
  /** The names on the document's `**Repositories:**` line; empty when it has none. */
  repositories: string[];
  /** Strict dependency reading for parallel scheduling. Older records are read in sequential order until the plan is read again. */
  waits?: PhaseWaits;
  runsAlone?: RunsAlone;
  /** The `**Attended:**` line's text (build preflight, schema 23). */
  attended?: string;
  /** The `**Early merge:**` line's text (build preflight, schema 23). Display only. */
  earlyMerge?: string;
  /** The `**Model tier:**` line's tier and reason (Kiln Phase Model Tiers AC-TIER-01). Display and model choice only; left out of plan comparisons. */
  modelTier?: import("../plan/phase-document.js").ModelTier;
}

export type RepositoryKind = "prd" | "named" | "added";

export interface CreatedBranch {
  name: string;
  commit: string;
  baseBranch: string;
}

/**
 * One of the PRD's repositories. An entry counts among them only once it has
 * `setupCompletedAt`; before that it holds what a setup under way, or a failed one, left.
 */
export interface RepositoryEntry {
  /** Kiln's name for it: the record key and its worktree folder's name, fixed once written. */
  name: string;
  /**
   * Its short name, kept only when it differs from `name`, which is then the whole-path form
   * (find repositories anywhere AC-FOLDER-01, schema 26).
   */
  shortName?: string;
  kind: RepositoryKind;
  mainCheckoutPath: string;
  /** `<owner>/<name>`. */
  github: string;
  baseBranch: string;
  worktreePath: string;
  addedInPhase?: string;
  addedAt?: string;
  baseCommit?: string;
  createdBranch?: CreatedBranch;
  setupCompletedAt?: string;
  /**
   * Where the run began in this repository (run restart "Data Models"): an existing branch's tip
   * when the run started, after a catch-up at Start; on a branch cut new, the entry's `baseCommit`
   * before its first catch-up at a stop. An entry not yet set up that has it is an existing-branch entry.
   */
  runStartCommit?: string;
  /** What fixed the base branch, where `kind` says otherwise: a press of Start the build went on from a branch a session's addition had made, or the other way round (Kiln Start the Build Repositories AC-LIST-03). */
  baseSet?: "build_start" | "session";
  /** The worktree existed before Start, and Kiln adopted it. */
  adoptedWorktree?: true;
  /** A catch-up begun in this repository and not yet recorded (run restart "Catching a Branch Up"). */
  catchUp?: { from: string; to: string };
}

/** One catch-up Kiln made (run restart AC-CURRENT-01); `toldSessionId` is the session whose run reported init after its prompt carried it. */
export interface BranchCatchUp {
  at: string;
  repository: string;
  branch: string;
  from: string;
  to: string;
  commits: number;
  toldSessionId?: string;
}

export type CompatibilityFeature = "live_messages" | "takeover" | "codex_history" | "antigravity_commands";
/**
 * A feature found agent information it needs missing or in a form Kiln doesn't recognise
 * (AC-AGENT-04). Additive and optional: records without notices read as before.
 */
export interface CompatibilityNotice {
  feature: CompatibilityFeature;
  agentId: AgentId;
  /** As reported by the agent, or `unrecognised`; codex_history: the read session's latest launch profile version. */
  agentVersion: string;
  /** Which needed field or event was missing or changed; never user text or values. */
  detail: string;
  attemptId?: string;
  observedAt: string;
}

/** The `settings` receipt's echo; the loop fields are absent on a receipt saved before them. */
/** The settings a `settings` receipt echoes; the three optional steps true for on (Kiln Optional Implementation Steps, "Interfaces"). */
export interface ControlSettingsEcho { phases_run?: PhasesRunChoice; at_most?: ParallelMaximum; keep_awake: boolean; resume_after_usage_limit: boolean; delivery_audit_loops?: number; test_audit_loops?: number; deliverable_review?: boolean; test_hardening?: boolean; refactor_pass?: boolean }

/** What ended a merge permission: the repository whose base branch changed, the branch it merges into now, and whether Allow early merges stays on for others. */
export interface PermissionsEndedBy { label: string; base_branch: string; early_merges_stay_on: boolean }

/** `pending_check`: the run is still to be read again. `check_failed`: it couldn't be, and why. `ready`: it was, and waits for Resume Kiln. */
export interface RestartReviewBarrier { releasedReceiptId: string; releaseOperationId: string; state: "pending_check" | "check_failed" | "ready"; error?: string }

export interface PrdRecord {
  /** The audit loop ledger, append-only (Kiln Deliver When Audit Loops Run Out, "Loops and the Ledger"); absent before Start. */
  auditLoops?: AuditLoopLedger;
  /** At most one per feature (technical design, Compatibility notices row). */
  compatibility?: CompatibilityNotice[];
  pendingContinuationAuthority?: string;
  preparation?: import("../engine/preparation-state.js").PreparationState;
  continuation?: import("../engine/continuation-state.js").ContinuationState;
  /**
   * What a person chose under Start from on a finished run's page (Kiln Pick Up Work Built by Hand
   * AC-PICKUP-06, schema 33): it holds while the page offers it, and a continued run doesn't carry it.
   */
  continuationStartFrom?: import("../engine/finished-start-from.js").StartFromChoice;
  completedPlanCheck?: import("../engine/completed-plan-discovery.js").CompletedPlanCheck;
  /** What GitHub last showed of a finished run's pull requests (schema 25; Kiln After Delivery "The Delivery Reading"). */
  afterDelivery?: import("../engine/delivery-reading.js").AfterDeliveryState;
  /**
   * The retained baseline Continue activated this execution with (schema 25; Kiln After Delivery
   * "The Plan Check", step 3): its completions with no waiver are this execution's carried-finished set.
   */
  continuationBaselineId?: string;
  /** The takeover record: a hold per activity and the run's Pause now (Kiln Parallel Phases, "Data Models"). */
  liveControl?: import("../live/holds.js").LiveControl;
  planReconciliation?: import("../engine/plan-reconciliation.js").PlanReconciliationState;
  controlEpoch?: string;
  controlRevision?: number;
  controlFingerprint?: string;
  controlApplied?: { ended?: string[]; ended_by?: PermissionsEndedBy; operationId: string; outcome: string; settings?: ControlSettingsEcho };
  /**
   * Stop waiting for a held instruction leaves the run in a restart review until a person lets it go
   * on (Kiln Run It Again, "Stop waiting and check the run"). Saved before that instruction is
   * settled, so a Kiln that stops part-way finishes the check at its next start.
   */
  restartReviewBarrier?: RestartReviewBarrier;
  billing?: BillingState;
  nextActivityKey?: string;
  activities?: import("../audit/workflow.js").ExecutionActivity[];
  completionAudits?: AuditState;
  executionId?: string;
  developmentAuthorization?: DevelopmentAuthorization;
  developmentDelivery?: DevelopmentLedger;
  schemaVersion: number;
  repository: { mainCheckoutPath: string; name: string; github: string };
  origin?: RequirementsOrigin;
  requirements?: RequirementsState;
  prdDirectory?: string;
  featureName: string;
  token: string;
  settings: Settings;
  refinementConfirmedAt?: string;
  startedAt?: string;
  setupCompletedAt?: string;
  completedAt?: string;
  /** The PRD's repository first, then named repositories in plan order, then added ones in the order added. */
  repositories: RepositoryEntry[];
  /** Keyed by the leaf Kiln launched, or `pr` for the pull-request session. */
  phases: Record<string, PhaseFacts>;
  /** `requestedFor`: the phase a pending request carried through a base-branch start waits on (missing worktree recovery, "Pause state at Start"). */
  pause: { requestedAt?: string; activeSince?: string; requestedFor?: string };
  /** The feature branch at the first Start, set when a base-branch start from the Folder missing page activates a fresh execution (schema 20). */
  branchStem?: string;
  /** The `activated` Folder missing start intent that produced this execution (schema 20); never carried to the next. */
  folderSetupStart?: { id: string; commandId: string; fromExecutionId: string };
  pullRequests?: PullRequestFacts[];
  mergedBranches?: MergedBranchFacts[];
  deliveryHistory?: DeliveryHistory;
  plan?: RecordedPlanPhase[];
  /** The phases already closed when this run first read its plan: they were built before it, and one closed since wasn't (Kiln Follow Your Run UI AC-PLAN-01). Absent on a record from before Kiln kept it until its next plan read. */
  closedBefore?: string[];
  /** When `plan` was last read and saved (schema 20); absent for records from earlier schemas until the next read. */
  planReadAt?: string;
  /** Append-only; Kiln never edits or removes an entry (AC-WAIVE-08). */
  waivers?: import("../engine/waivers.js").Waiver[];
  /**
   * The starting point chosen on Documents found (run restart AC-FROM-01). On a not-started record,
   * absent means computed at each preview; on a started record, absent reads as `new`.
   */
  start?: { from: "new" | "existing"; bringUpToDate: boolean };
  /** The commit Kiln started from, and what changed since Documents found was drawn (run restart AC-FROM-06). */
  startedFrom?: string;
  /** Each catch-up Kiln made (run restart AC-CURRENT-01). */
  branchCatchUps?: BranchCatchUp[];
  /** The build preflight's mark and activities (schema 23; build preflight "Data Models"). */
  preflight?: import("../engine/preflight.js").PreflightState;
  /** The furthest the bar has reached in this execution, from 0 to 1 (schema 36; Kiln Follow Your Run UI AC-JOURNEY-03). */
  journey?: { furthest: number };
  /** The Requirements rows done before Kiln's run began (schema 36; Kiln Follow Your Run UI AC-PLAN-01). */
  requirementsBefore?: import("../requirements/rows.js").RequirementBefore[];
  /** This PRD has settings of its own, so the person's saved ones don't reach it; it decides nothing after Start (schema 36; Kiln Follow Your Run UI AC-DEFAULTS-03). */
  ownSettings?: true;
  /** The settings rows the person changed on this PRD and hasn't saved or gone back from (schema 36; Kiln Follow Your Run UI AC-DEFAULTS-02). */
  settingsChangedHere?: SavableRowKey[];
  /** While Save as my defaults writes the saved settings: the revision they had before it. One left by a Kiln that closed meanwhile says the save was cut off (schema 36; Kiln Follow Your Run UI AC-DEFAULTS-02). */
  savingSettingsOver?: string;
  /** Merge automatically was turned on while this finished run offered new phases: it is for the run they start, never for this one's pull requests (schema 36; Kiln Follow Your Run UI AC-SETTINGS-01). */
  autoMergeNextRun?: true;
  autoMergeEndedBy?: { address: string; branch: string; at: string };
  earlyMergesEndedBy?: { address: string; branch: string; at: string };
  /** Each name a phase document writes for another repository, with the repository it last reached: Kiln's name for it and its address. A name that reaches nothing for now still has the base branch saved for that one (schema 38; Kiln Start the Build Repositories AC-MERGE-01). */
  reachedNames?: Record<string, { name: string; address: string }>;
  /** Before Start, how much of the requirements the last save found done by hand: 0 none that closes a row, 1 the design, which closes the early review, 2 all of them (Kiln Follow Your Run UI AC-DEFAULTS-03). */
  overBeforeStart?: 0 | 1 | 2;
  /** The Models tab's rows that are over, each with its choices at that moment (schema 36; Kiln Follow Your Run UI AC-MODELS-04). */
  modelRowsOver?: ModelRowsOver;
}

export type InterruptCause = "sigint" | "sighup" | "sigterm" | "sleep";

/**
 * An attempt eligible for live control (technical design, Live control eligibility).
 * `profile` is `claude-code-<version>/darwin` for new attempts, recorded for diagnostics and
 * never compared; older values stay as saved. The contracts are additive: a record without
 * them reads as unproven.
 */
export interface LiveRunFacts {
  attemptId: string; gateDirectory: string; configRoot: string; profile: string;
  /** Absent on a Claude Code attempt. A Cursor attempt's gate is kept by its terminal adapter, and an Antigravity attempt's by its session driver. */
  agentId?: "cursor" | "antigravity";
  /** The message contract was offered at launch (`--replay-user-messages`). */
  literalInput?: boolean;
  /** Claude Code's `--version` as reported, or `unrecognised`; notices name it. */
  agentVersion?: string;
  messageContract?: LiveContract;
  hookContract?: LiveContract;
  /** Claude Code exited before its first event naming a live argument; the attempt relaunched once without them. */
  rejectedLaunch?: { argument: string; exitCode: number | null; at: string };
}
export type LiveContract = "unproven" | "unrecognised";

export interface CursorRunFacts {
  commands?: import("./development-delivery.js").CommandEvidence[];
  attemptId: string;
  processOwner: string;
  ownedProcesses?: { pid: number; startTime: string }[];
  /** The generation admitted last; `generations` lists every one this attempt admitted. */
  generation?: string;
  generations?: string[];
  /**
   * Live instructions for this attempt's terminal, in the order Kiln accepted them (technical
   * design, "Delivering a literal instruction"). The text stays in the command journal: `digest`
   * is of the single-line JSON written. `generation` is the one that answers it, once known,
   * and `workedAt` when that generation was first seen at work.
   */
  inputs?: { id: string; digest: string; attemptedAt: string; generation?: string; workedAt?: string; writtenAt?: string; outcome?: "not_sent" | "uncertain"; seenAt?: string; answeredAt?: string; endedAt?: string }[];
  outstanding: Record<string, string>;
  delegates: number;
  previousDelegates?: string[];
  priorMessages?: number;
  priorDigest?: string;
  inputAttemptedAt?: string;
  /** A fresh launch whose prompt Cursor kept unsent in its editor, with no saved conversation: nothing reached the model. */
  promptUnsentAt?: string;
  /** Delegate transcripts with no end row when this attempt's processes were stopped: cut off, not running. */
  interruptedDelegates?: string[];
  /** Delegate conversations this attempt saw start or whose tools it admitted; each must be saved under the chat's subagents/ by settlement. */
  delegateChats?: string[];
  /** Delegates whose end the CLI reported to this attempt (Cursor CLI 2.x `SubagentStop`, `StopFailure` or `StopCancelled`). */
  delegateEnds?: string[];
  confirmedModel?: string;
  terminal?: boolean;
  settled?: boolean;
  failure?: string;
  /** Why the attempt's processes couldn't be shown to have stopped, until a later look shows it. */
  cleanupFailure?: string;
}

/** An action Antigravity CLI asked permission for, which Kiln refused (Kiln Antigravity CLI, "The refusal record"). */
export interface RefusedAction {
  tool: string;
  /** The command line for `run_command`; for any other tool, its name and the first location's path. */
  action: string;
  at: string;
}

/** What one run of an Antigravity CLI session recorded (Kiln Antigravity CLI, "Data Models"). */
export interface AntigravityRunFacts {
  /** The `agy` version `initialize` reported. */
  version?: string;
  /** The model, effort and mode the session read back, set once all three match what Kiln asked for. */
  confirmed?: { model: string; effort?: string; mode: string };
  /** When the run's first `session/prompt` was written: a conversation began ("Running a Session", step 4). */
  promptedAt?: string;
  refusals: RefusedAction[];
  /** Follow-up prompts sent after a refused request in this attempt. */
  followUps: number;
  commands: import("./development-delivery.js").CommandEvidence[];
  processOwner: string;
  ownedProcesses?: { pid: number; startTime: string }[];
  /** A process of this run Kiln couldn't stop when the attempt ended; it holds a resume until a later try stops it. */
  cleanupFailure?: string;
  /** The turn answering the latest prompt ended with a question still waiting; it is the run's result. */
  question?: true;
  /** The usage reading that decides why the turn ended was taken ("Reaching a Limit During Work"); once for a run. */
  limitRead?: true;
  /** The run ended on Antigravity's own message that a limit is used up, with the reset it gave ("Reaching a Limit During Work"). */
  quotaNotice?: { at: string; resetsAt?: string };
  /** A turn ended in an error, or normally: what the fresh usage reading decides a limit stop from ("Reaching a Limit During Work"). */
  turnError?: string;
  /**
   * Why the run failed: before any prompt, not signed in, a refused model, effort or mode, a
   * conversation that couldn't be opened, or one open in a terminal ("Two controllers"); at any
   * point, a program that stopped answering as ACP does.
   */
  failure?: { kind: "not_signed_in" | "refused_setting" | "conversation" | "terminal" | "protocol"; message: string };
  /**
   * The person's messages written to this attempt, oldest first ("Send a message"): when each
   * prompt was written, and when the first model response of its own turn arrived. A restarted
   * Kiln reads its receipts from here; a message is never written twice.
   */
  messages?: { id: string; writtenAt: string; receivedAt?: string }[];
}

/** The most launches Kiln makes for one request before it stops (Kiln Run It Again AC-RETRY-01). */
export const LAUNCH_TRIES = 3;

/**
 * What Kiln knows of whether a launch got its prompt (Kiln Run It Again, "Data Models"):
 * `preparing` until Kiln is about to send it, `send_intent` from just before the write,
 * `confirmed` once the agent took it, `not_started` once Kiln knows it never did, and
 * `unconfirmed_cleared` when a later check found nothing of it in Claude Code's saved history.
 */
export type LaunchHandoff = "preparing" | "send_intent" | "confirmed" | "not_started" | "unconfirmed_cleared";

/** Claude Code's saved conversation as it stood before a prompt was sent, which a later check compares. */
export type PriorTranscript = { exists: false } | { exists: true; path: string; size: number; sha256: string; subagents: string[] };

export interface SessionRun {
  /** Which launch of its series this run was, from 1, and the series it belongs to: its first launch's attempt ID. */
  launchTry?: number;
  seriesId?: string;
  handoff?: LaunchHandoff;
  priorTranscript?: PriorTranscript;
  /** Why the launch failed, in Kiln's words, with no credential in it. */
  launchError?: string;
  /**
   * The agent refused the launch before any prompt: its sign-in or access, the model or settings
   * asked for, the new session itself, or reopening the conversation. Never a launch to make again.
   */
  launchRefusal?: { kind: "access" | "selection" | "session" | "reopen"; message: string };
  /** The processes of an ended launch Kiln couldn't confirm stopped; nothing else launches for the step until they are. */
  cleanupUnresolved?: string;
  /** The process list couldn't be read when the run's tracked processes were to be stopped, so Kiln looks again by itself. */
  cleanupUnread?: true;
  /** Why Kiln can't tell whether an ended Claude Code run took its prompt; a safety problem until a check settles it. */
  deliveryUnresolved?: string;
  antigravity?: AntigravityRunFacts;
  cursor?: CursorRunFacts;
  live?: LiveRunFacts;
  control?: { operationId: string; attemptId: string; submitted?: boolean; promptDigest: string; delivered?: boolean };
  billing?: BillingSummary;
  /** Codex semantic turn/dispatch facts, independent of the private server's exit. */
  codex?: CodexRunFacts;
  pid?: number;
  processStartTime?: string;
  startedAt: string;
  endedAt?: string;
  exitCode?: number;
  signal?: string;
  spawnError?: { code: string; message: string };
  /**
   * `person_resume`: the person pressed Resume at Needs you or Resume now (usage-limit recovery
   * AC-RESUME-02); `limit_resume`: Kiln resumed by itself at the end of a wait (AC-AUTO-02).
   */
  cause: "launch" | "resume" | "person_resume" | "limit_resume";
  /** Set at the run's end when a usage limit refused it (AC-AUTO-01). */
  limitRefusal?: LimitRefusal;
  preWorkRefusal?: { kind: "quota" | "selection"; reason: string };
  /** The account the reading just before a resume found signed in. */
  account?: AccountIdentity;
  /** The note the person sent with Resume, or when they had Kiln run an audit again, trimmed, as the session got it (AC-RESUME-03; Kiln Run It Again AC-AGAIN-01). */
  note?: string;
  /** `kiln_stopped`: its process ended while no Kiln ran, and a restarted Kiln found it gone, so when it was cut off isn't known. */
  interruptedBy?: InterruptCause | "kiln_stopped";
  interruptedAt?: string;
  /** Result sidecars retain per-result cost deltas; this is the final cumulative observation, never their sum. */
  claudeResults?: { count: number; cumulativeCostUsd?: number };
  /** Why a hook, not Kiln's pause, ended a Claude session that gave no final message, as its output says. */
  hookStop?: string;
  /**
   * `terminalReason`: Claude Code's `terminal_reason`, such as `hook_stopped`. Under `cursor_stop` and
   * `antigravity_stop`, `text` is what Kiln says ended the run and `agentText` the agent's own last
   * message, when it left one; read it with `agentMessage` (run-verdict.ts).
   */
  result?: { subtype: string; isError: boolean; text?: string; agentText?: string; terminalReason?: string };
  /** What the agent asked through its own question tool, when that is what ended the run (Kiln Follow Your Run UI AC-STOP-01). */
  question?: string;
}

export interface CodexAccountProvenance {
  at: string;
  accountId?: string;
  email?: string;
  plan?: string;
}

export interface CodexExecutionProfile {
  /** Actual installed Codex version at this attempt; historical profiles stay unchanged. */
  version: string;
  cwd: string;
  writableRoots: string[];
  repositories: { path: string; branch: string }[];
  skills: { name: string; path: string }[];
  powerShell?: { executable: string; version: string };
}

export interface CodexTurnExecution extends AgentChoice {
  threadId: string;
  turnId: string;
  at: string;
  cwd: string;
}

export interface CodexRunFacts {
  intentAt: string;
  /** The first item the model issued in this run, on the parent or a child thread (Kiln Phase Model Tiers, "When an Activity Starts"). */
  firstResponseAt?: string;
  requested: AgentChoice;
  account: CodexAccountProvenance;
  profile: CodexExecutionProfile;
  effective?: AgentChoice;
  instructionSources?: string[];
  dispatch?: { at: string; previousTurnIds: string[] };
  turnId?: string;
  terminal?: { status: "completed" | "interrupted" | "failed"; error?: unknown; at?: string; modelActivityCount?: number };
  errors?: { at: string; threadId: string; turnId: string; error: unknown; willRetry: boolean }[];
  automaticUsageEvidence?: { fingerprint: string; accountId: string; at: string };
  observed?: CodexTurnExecution[];
  humanRequests: { at: string; method: string; request: unknown; decision: unknown; stopped: boolean }[];
  modelActivityAt: string[];
  failure?: string;
  verificationFailure?: string;
  /** Describes the known process set, never universal containment of detached daemons. */
  cleanup?: "tracked_processes_stopped" | "unknown";
  cleanupWarning?: string;
  cleanupFailure?: string;
  backgroundTerminals?: { threadId: string; processId: string; osPid?: number }[];
  ownedProcesses?: { pid: number; startTime: string }[];
  processOwner?: string;
  reconciliation?: "not_dispatched" | "settled" | "ambiguous";
}

export interface CodexUsageRecovery {
  generation: number;
  blockedAccountId?: string;
  consumed?: { fingerprint: string; accountId: string; at: string };
  release?: { state: "allowed" | "blocked" | "unknown"; reason: string; accountId?: string; at: string };
}

/** A progress step's start. Commit and Push start at a Bash call, the rest at a Skill call. */
export interface StepStart {
  name: StepName;
  startedAt: string;
}

export const STEP_NAMES = ["Build", "Deliverable review", "Test hardening", "Commit", "Refactor pass", "Push"] as const;
export type StepName = (typeof STEP_NAMES)[number];

/**
 * The name each step is shown by. The stored `Commit` step is shown as Test & commit: before the
 * phase closes the session runs the full test suite, then commits (Kiln Phase Progress Steps
 * AC-PROG-01). Saved records keep `Commit`, so no saved data changes.
 */
export const STEP_LABELS: Record<StepName, string> = {
  Build: "Build",
  "Deliverable review": "Deliverable review",
  "Test hardening": "Test hardening",
  Commit: "Test & commit",
  "Refactor pass": "Refactor pass",
  Push: "Push",
};

/** The name a step is shown by; the last step of a phase on a branch of its own is its merge back (Kiln Parallel Phases AC-MERGE-01). */
export const stepLabel = (step: StepName, mergesBack: boolean): string => step === "Push" && mergesBack ? "Merge back" : STEP_LABELS[step];

export interface SessionRecord {
  /**
   * An Antigravity CLI session (Kiln Antigravity CLI, "Data Models"): the saved family and the base
   * model it resolved to at launch, the usage group its limits count by (null until a reading places
   * the base model, then kept), its conversation, and the `/skills` list saved at launch.
   */
  antigravity?: { family: string; base: string; group: "gemini" | "claude_gpt" | null; conversationId?: string; resumeError?: string; skills: { name: string; path: string }[] };
  cursor?: { launchSpec: string; chatId?: string; transcript?: string; skills?: { name: string; path: string }[] };
  /** Changes before any replacement of saved output; ordinary appends retain the generation. */
  outputGeneration?: string;
  /** Explicit binding for inspection; older records require retained controller migration evidence. */
  executionId?: string;
  activityId?: string;
  codex?: { launchIntent: CodexExecutionProfile; originalAccount: CodexAccountProvenance; conversationUnavailable?: boolean; resumeError?: string; recoveryObserved?: CodexTurnExecution[]; historyError?: string; usageRecovery?: CodexUsageRecovery };
  /** Codex's persistent identity; the local storage key stays sessionId. */
  conversation?: { threadId?: string; sessionTreeId?: string; codexHome?: string; knownThreadIds?: string[] };
  agentId?: AgentId;
  schemaVersion: number;
  sessionId: string;
  phaseId: string;
  kind: "requirements" | "phase" | "pull_request" | "delivery_audit" | "test_audit" | "preflight" | "merge" | "plan_push";
  createdAt: string;
  /** The chosen alias, as passed to --model. */
  model: string;
  /** The concrete model ID the session's init event reported. */
  initModel?: string;
  /** When the session got its first response from the model (Kiln Phase Model Tiers, "When an Activity Starts"). */
  firstResponseAt?: string;
  /**
   * The refused run a launch at the end of a wait follows (Kiln Phase Model Tiers, "A Wait Before
   * the Start"); `next_slot`: the run whose choice was refused, so the next one launched;
   * `ended_before_began`: the launch that never got its work, launched again (Kiln Run It Again).
   */
  relaunchOf?: { sessionId: string; run: number; reason?: "next_slot" | "ended_before_began" };
  /**
   * The launch decision this session was launched on (Kiln Phase Model Tiers, "The launch
   * decision"; Kiln Model Modes, "Data Models"), saved before its process starts: where the choice
   * came from, whether the settings in force were the PRD's own, and whether the fallback was
   * used: with the threshold setting, on a limit at or above the threshold; with the fallback used
   * for everything, because of that setting, with no limit or threshold.
   */
  launch?: {
    from: "model_defaults" | "changed" | "one_model" | "saved";
    claudeCodeMissing?: true;
    ownSettings?: true;
    /** Picked for this one audit when it was run again (Kiln Run It Again AC-PAGE-04). */
    forThisAudit?: true;
    decisionId?: string;
    executionId?: string;
    reviewedTerms?: string[];
    attemptedSlots?: number[];
    /** The dispatch this attempt belonged to ended, so a later launch decides afresh instead of continuing after its refusal (AC-ROUTE-03). */
    dispatchEnded?: true;
    settingsRevision?: string;
    candidates?: (import("../models/launch-decision.js").DecisionChoice & { slot: number })[];
    substituteSlot?: number;
    savedPrimary?: import("../models/model-defaults.js").FamilyChoice;
    fallback?: { slot?: number; skipped?: string[]; used: boolean; forEverything?: true; limit?: { agentId: AgentId; label: string; percent?: number }; threshold?: number; first?: { agentId: AgentId; model: string; modelName: string; effort?: string }; reason?: string };
  };
  modelDisplayName: string;
  /** The --effort Kiln passed; absent when it passed none. */
  effort?: Effort;
  permissionMode?: string;
  claudeVersion?: string;
  /** The folder the session was launched in; absent in a schema 1 record, where it is the PRD's worktree. */
  workingDirectory?: string;
  runs: SessionRun[];
  sleeps: { at: string; seconds: number; detectedAt: string; run: number }[];
  lastSkill?: { name: string; at: string };
  steps: StepStart[];
  /** Kiln 1.3.0 only: sentences an audit prompt quoted as the person's. Kiln no longer writes or reads it. */
  carried?: { sentence: string; source: string }[];
  /**
   * A pull-request session: the block its description opens with (**For you**, **Closing audits**,
   * **Settled during the build**) as its latest launch or resume was given it, saved before that
   * process starts (Kiln Deliver When Audit Loops Run Out AC-LEFT-01). Absent on a session from
   * before Kiln saved blocks, which therefore never counts as having delivered this run's block.
   * `run` is the index of the run it was given to, so a launch or resume that never started a run
   * leaves the earlier run's delivery unchanged.
   */
  deliveryBlock?: { block: string; run: number };
  /**
   * `carry_on`: the launch was a carry-on session for a stopped phase (run restart AC-CARRY-05).
   * `run_again`: a person had Kiln run a stopped audit again (Kiln Run It Again AC-AGAIN-01).
   * Absent for an ordinary launch.
   */
  startedAs?: "carry_on" | "run_again";
  /** A run-again launch: the choice and skill its audit takes on once this session has its work, removed as it does (Kiln Run It Again, "Data Models"). */
  auditLaunch?: { runOn?: import("../audit/contracts.js").AuditPick; skill?: { name: string; path: string; digest: string } };
}

export const PR_PHASE_KEY = "pr";

export class NewerSchemaError extends Error {}

export function prdRecordPath(stateDirectory: string): string {
  return join(stateDirectory, "prd.json");
}

export function sessionDirectory(stateDirectory: string, phaseKey: string, sessionId: string): string {
  return join(stateDirectory, phaseKey, sessionId);
}

export function readPrdRecord(stateDirectory: string): PrdRecord | undefined {
  const path = prdRecordPath(stateDirectory);
  let record: PrdRecord | undefined;
  try { record = readJson<PrdRecord>(path); } catch (error) { throw new Error(`Cannot read ${path}: ${(error as Error).message}`, { cause: error }); }
  if (record && record.schemaVersion > SCHEMA_VERSION) {
    throw new NewerSchemaError(`Kiln's record for this PRD was written by a newer Kiln (schema ${record.schemaVersion}). Update Kiln and run kiln run again.`);
  }
  try {
    if (record && record.schemaVersion < SCHEMA_VERSION) {
      const original = new AuditStore(stateDirectory).putBytes(readFileSync(path, "utf8"));
      const migrationPath = join(stateDirectory, "audit-migration.json");
      const saved = readJson<{ executionId: string; original: string }>(migrationPath);
      if (saved && (typeof saved.executionId !== "string" || !saved.executionId || typeof saved.original !== "string")) throw new Error("Invalid retained audit migration identity.");
      record.executionId ??= saved?.executionId ?? randomUUID();
      if (!saved) writeJsonAtomically(migrationPath, { executionId: record.executionId, original });
    }
    return record === undefined ? undefined : migrateRecord(record, stateDirectory);
  } catch (error) { throw new Error(`Invalid record ${path}: ${(error as Error).message}`, { cause: error }); }
}

/** The default workspace folder: `.worktrees/<PRD folder name>` beside the PRD's repository (AC-SPACE-01). */
export function defaultWorkspaceFolder(mainCheckoutPath: string, prdDirectoryFromRoot: string): string {
  return join(dirname(mainCheckoutPath), ".worktrees", prdDirectoryFromRoot.split("/").at(-1)!);
}

interface SchemaOnePhase {
  startCommit?: string;
  pushedSha?: string;
  commitCount?: number;
}

/**
 * Reads an older record as schema 4, with no Git call. Schema 1 to 2: one `prd` repository entry
 * when it was started or holds Kiln's branch, each phase's commits under that repository, the
 * pull request as a one-entry list and each check's fact as a one-item list. Schema 2 to 3 adds
 * nothing to the record, since no record before it holds a run the person resumed; the version
 * alone moves, so an older Kiln refuses it. A PRD already underway gets "Resume after a usage
 * limit" on, as a new one does (UI-003). Schema 4 adds the Claude agent and moves saved choices
 * into its map without changing conversation keys. Written as schema 4 at its next write.
 */
export function migrateRecord(record: PrdRecord, stateDirectory?: string): PrdRecord {
  assertContinuationState(record.continuation);
  assertPreparationState(record.preparation);
  // Schema 35 reads version 1's one hold as the one entry of version 2's holds; a run paused or taken over before the upgrade carries on as it was.
  const liveControl = migrateLiveControl(record.liveControl);
  if (!liveControl) delete record.liveControl;
  else { const problem = liveControlProblem(liveControl, record.executionId); if (problem) throw new Error(problem); record.liveControl = liveControl; }
  if (record.controlEpoch !== undefined && typeof record.controlEpoch !== "string" || record.controlRevision !== undefined && (!Number.isSafeInteger(record.controlRevision) || record.controlRevision < 0) || record.controlFingerprint !== undefined && !/^[a-f0-9]{64}$/.test(record.controlFingerprint) || record.controlApplied !== undefined && (typeof record.controlApplied.operationId !== "string" || typeof record.controlApplied.outcome !== "string")) throw new Error("Malformed durable control metadata.");
  if (record.controlApplied?.settings && (typeof record.controlApplied.settings.keep_awake !== "boolean" || typeof record.controlApplied.settings.resume_after_usage_limit !== "boolean")) throw new Error("Malformed durable control settings.");
  const barrier = record.restartReviewBarrier;
  if (barrier !== undefined && (typeof barrier.releasedReceiptId !== "string" || typeof barrier.releaseOperationId !== "string" || !["pending_check", "check_failed", "ready"].includes(barrier.state) || (barrier.state === "check_failed") !== (typeof barrier.error === "string"))) throw new Error("Malformed restart review.");
  for (const phase of Object.values(record.phases ?? {})) if (phase.completedByOperation !== undefined && typeof phase.completedByOperation !== "string") throw new Error("Malformed completion operation reference.");
  const reconciliation = record.planReconciliation;
  if (reconciliation) {
    if (reconciliation.baselineId !== undefined && !/^[a-f0-9]{64}$/.test(reconciliation.baselineId)) throw new Error("Malformed retained plan reference.");
    const notice = reconciliation.handback;
    if (notice && (typeof notice.source !== "string" || !Array.isArray(notice.addedPhaseIds) || !notice.addedPhaseIds.every(id => typeof id === "string") || !Number.isSafeInteger(notice.remainingCount) || notice.remainingCount < 0 || !Number.isFinite(Date.parse(notice.acceptedAt)))) throw new Error("Malformed handback notice.");
    if (reconciliation.check && (!["accepted", "failed"].includes(reconciliation.check.status) || !Number.isFinite(Date.parse(reconciliation.check.attemptedAt)) || reconciliation.check.status === "failed" && typeof reconciliation.check.problem !== "string")) throw new Error("Malformed plan reconciliation check.");
  }
  if (record.schemaVersion > SCHEMA_VERSION) throw new NewerSchemaError("Update Kiln to read this newer record.");
  if (!Number.isInteger(record.schemaVersion) || record.schemaVersion < 1) throw new NewerSchemaError("Unrecognized Kiln record schema.");
  if (record.schemaVersion >= 5 && record.schemaVersion < 9) {
    // A missing legacy environment is corruption, never a new branch-wide grant.
    for (const grant of record.developmentAuthorization?.grants ?? []) normalizeTarget(grant.target);
    for (const candidate of record.settings.developmentDeployments?.targets ?? []) normalizeTarget(candidate.target);
  }
  // A run from a brief or intake saved with a document label in its name, such as ": Business Intent", carries on under the name alone.
  if (record.origin?.kind === "brief" || record.origin?.kind === "intake") {
    // The run's name is its PRD's title once that is written, and is then left whole.
    if (record.featureName === record.origin.title) record.featureName = withoutDocumentLabel(record.featureName);
    record.origin.title = withoutDocumentLabel(record.origin.title);
  }
  // Retired cross-PRD preference metadata is not execution authority. Keep the
  // effective choices and grants so reopening this PRD preserves its scope.
  if (record.settings.developmentDeployments !== undefined) {
    const choices = record.settings.developmentDeployments as unknown as Record<string, unknown>;
    delete choices.rememberForPrdRepository;
    delete choices.useSavedTargetsForThisPrd;
    delete choices.preferenceRevision;
  }
  if (record.schemaVersion >= 5) {
    for (const owned of [...(record.developmentDelivery?.assessments ?? []), ...(record.developmentDelivery?.checkpoints ?? [])]) owned.owner ??= deliveryOwner(owned);
    const recovery = record.developmentAuthorization?.activationRecovery;
    if (recovery) { recovery.stoppedOwner ??= deliveryOwner({ phaseId: recovery.stoppedPhaseId }); recovery.owners ??= recoveryOwners(recovery); }
    assertDevelopmentState(record);
  }
  if (record.schemaVersion < 6) {
    record.executionId ??= randomUUID();
    record.completionAudits = { revision: 0, policy: record.completedAt ? "legacy_complete" : "required", activities: [], evidence: [] };
  }
  if (record.completionAudits && (!record.executionId || !Number.isSafeInteger(record.completionAudits.revision) || !["required", "legacy_complete"].includes(record.completionAudits.policy) || !Array.isArray(record.completionAudits.activities) || !Array.isArray(record.completionAudits.evidence))) throw new Error("Invalid completion audit state.");
  if (record.schemaVersion < 5) { if (record.startedAt) record.executionId ??= randomUUID(); record.developmentAuthorization = restrictedAuthorization(); record.developmentDelivery = emptyDevelopmentLedger(); record.settings.developmentDeployments = { enabled: false, targets: [] }; }
  if (record.schemaVersion < 8) record.billing = newBillingState(record.executionId ??= randomUUID());
  // Schema 27: one choice for the PRD becomes each activity's (Kiln Phase Model Tiers, "Migration to schema 27").
  if (record.schemaVersion < 27) migrateModelChoices(record, stateDirectory);
  // Schema 28: the preflight, the pull request session, the merge and the plan push get an entry of their own, filled from the Audits entry (Kiln Model Modes AC-CARRY-01).
  if (record.schemaVersion < 28 || record.schemaVersion === 28 && record.requirements) migratePreflightPrChoice(record.settings.modelChoices);
  if (record.schemaVersion < 30 && record.billing) delete record.billing.approval;
  // Schema 31: the Preflight and pull request entry becomes the Preflight and Pull request entries, each a copy of it (Kiln Preflight and Pull Request Models AC-SPLIT-03).
  if (record.schemaVersion < 31) splitPreflightPrChoice(record.settings.modelChoices);
  assertBillingState(record.billing, record.executionId);
  assertModelChoices(record.settings.modelChoices);
  // Retire only the old confinement predicate; keep every independent recovery obligation.
  for (const facts of Object.values(record.phases)) {
    delete facts.outsideConfirmations;
    delete facts.codexAudits;
    delete facts.codexConfirmations;
    if (facts.stop) facts.stop.checks = facts.stop.checks.filter(check => check.name !== "Stayed in the workspace");
    if (facts.wait) facts.wait.checks = facts.wait.checks.filter(check => check.name !== "Stayed in the workspace");
  }
  record.settings.resumeAfterUsageLimit ??= true;
  // Schema 19: a saved stop's check run predates items, so Mark complete waits for a fresh recheck.
  if (record.schemaVersion < 19) {
    for (const facts of Object.values(record.phases)) if (facts.stop) facts.stop.run ??= { id: randomUUID(), at: facts.stop.checkedAt, origin: "stop", finished: true };
    const hold = record.billing?.hold;
    if (hold) {
      hold.run ??= { id: randomUUID(), at: hold.at, origin: "stop", finished: true };
      hold.checks ??= holdChecks(record, hold);
    }
  }
  assertWaivers(record.waivers);
  // Schema 21: a stop row saved earlier that reports why the activity stopped is marked by its name (run restart AC-CASE-03).
  if (record.schemaVersion < 21) {
    for (const facts of Object.values(record.phases)) if (facts.stop) markReasonRows(facts.stop.checks);
    if (record.billing?.hold?.checks) markReasonRows(record.billing.hold.checks);
  }
  // Schema 22 added audit loop limits; a record from before them takes the defaults.
  if (record.schemaVersion < 22) record.settings.auditLoops ??= defaultLoopSettings();
  // Schema 24: a loop is one run of an audit (Kiln Deliver When Audit Loops Run Out, "Upgrade"). The
  // limits stay as recorded and the released third setting goes; the ledger is rebuilt as audit
  // runs, and a run already at its pull request, or complete, holds its limits from then.
  if (record.schemaVersion < 24) migrateLoops(record);
  assertAuditLoopSettings(record.settings.auditLoops);
  assertLedger(record.auditLoops);
  // Schema 32 adds the optional steps (Kiln Optional Implementation Steps, "Data Models"); nothing migrates.
  assertStepsOff(record.settings.stepsOff);
  // Schema 35 adds the optional parallel setting. Older PRDs continue one at a time.
  const phasesRun = record.settings.phasesRun;
  if (phasesRun !== undefined && (!phasesRun || !isParallelMaximum(phasesRun.max))) throw new Error("Malformed Phases run setting.");
  // Auto merge when done and its decision are optional, so older records need nothing (Kiln After Delivery, "Auto Merge When Done").
  if (record.settings.autoMerge !== undefined && typeof record.settings.autoMerge !== "boolean") throw new Error("Malformed Auto merge when done setting.");
  const auto = record.afterDelivery?.autoMerge;
  if (auto && (!["started", "held", "refused"].includes(auto.outcome) || !Number.isFinite(Date.parse(auto.at)))) throw new Error("Malformed auto merge decision.");
  for (const facts of Object.values(record.phases)) assertPhaseSteps(facts.steps);
  // Schema 25: a check result saved under the old rules is dropped, so no stale "Plan needs reconciliation"
  // or waiting panel renders before the first new check (Kiln After Delivery "Data Models and Upgrade").
  if (record.schemaVersion < 25) delete record.completedPlanCheck;
  // Schema 26 adds a repository's optional `shortName` (find repositories anywhere "Data Models"); every earlier entry was named by folder, so it is read as it was.
  if (record.continuationBaselineId !== undefined && !/^[a-f0-9]{64}$/.test(record.continuationBaselineId)) throw new Error("Malformed continuation baseline reference.");
  // Schema 23 adds `preflight`; a record from earlier has none, so its preflight is not settled (build preflight "Upgrade").
  assertPreflightState(record.preflight);
  // Schema 36 adds the bar's furthest position, which the first snapshot works out for an older record, and the rows done before Kiln.
  if (record.journey !== undefined && !(Number.isFinite(record.journey?.furthest) && record.journey.furthest >= 0 && record.journey.furthest <= 1)) throw new Error("Malformed furthest position.");
  if (record.closedBefore !== undefined && !(Array.isArray(record.closedBefore) && record.closedBefore.every(id => typeof id === "string"))) throw new Error("Malformed phases closed before Kiln.");
  if (record.requirementsBefore !== undefined && !(Array.isArray(record.requirementsBefore) && record.requirementsBefore.every(row => typeof row?.key === "string" && typeof row.title === "string" && typeof row.skill === "string"))) throw new Error("Malformed requirements rows done before Kiln.");
  // Until schema 36 a new PRD started with what Kiln ships, so a person changed every setting that differs from it.
  // The models of work already over are filled in by the engine, which reads the settings files.
  if (record.schemaVersion < 36) {
    const changed = differsFromShipped(record.settings);
    if (changed.length) { record.settingsChangedHere = changed; if (!record.startedAt) record.ownSettings = true; }
  }
  if (record.ownSettings !== undefined && record.ownSettings !== true || record.settingsChangedHere !== undefined && !(Array.isArray(record.settingsChangedHere) && record.settingsChangedHere.every(key => SAVABLE_ROWS.includes(key))) || record.savingSettingsOver !== undefined && typeof record.savingSettingsOver !== "string") throw new Error("Malformed settings of this PRD.");
  assertRowsOver(record.modelRowsOver);
  // Schema 20 adds `planReadAt`, written with the next plan read; the migration leaves it unset.
  if (record.planReadAt !== undefined && !Number.isFinite(Date.parse(record.planReadAt))) throw new Error("Malformed plan read time.");
  if (record.schemaVersion >= 2) {
    record.schemaVersion = SCHEMA_VERSION;
    return record;
  }
  const old = record as PrdRecord & { baseCommit?: string; createdBranch?: CreatedBranch; pullRequest?: Omit<PullRequestFacts, "repository"> };
  const name = record.repository.name;
  record.settings.workspaceFolder ??= defaultWorkspaceFolder(record.repository.mainCheckoutPath, writtenDirectory(record));
  record.settings.bases ??= {};
  record.repositories = [];
  if (record.startedAt !== undefined || old.createdBranch !== undefined) {
    record.repositories.push({
      name,
      kind: "prd",
      mainCheckoutPath: record.repository.mainCheckoutPath,
      github: record.repository.github,
      baseBranch: old.createdBranch?.baseBranch ?? record.settings.baseBranch,
      worktreePath: record.settings.worktreePath,
      ...(old.baseCommit === undefined ? {} : { baseCommit: old.baseCommit }),
      ...(old.createdBranch === undefined ? {} : { createdBranch: old.createdBranch }),
      ...(record.setupCompletedAt === undefined ? {} : { setupCompletedAt: record.setupCompletedAt }),
    });
  }
  delete old.baseCommit;
  delete old.createdBranch;
  for (const facts of Object.values(record.phases)) {
    const phase = facts as PhaseFacts & SchemaOnePhase;
    facts.repositories ??= {};
    if (phase.startCommit !== undefined) {
      facts.repositories[name] = {
        startCommit: phase.startCommit,
        ...(phase.pushedSha === undefined ? {} : { pushedSha: phase.pushedSha }),
        ...(phase.commitCount === undefined ? {} : { commitCount: phase.commitCount }),
      };
    }
    delete phase.startCommit;
    delete phase.pushedSha;
    delete phase.commitCount;
    for (const check of facts.stop?.checks ?? []) {
      const one = check as CheckResult & { fact?: string };
      if (one.facts === undefined) one.facts = one.fact === undefined ? [] : [one.fact];
      delete one.fact;
    }
  }
  if (old.pullRequest !== undefined) record.pullRequests = [{ repository: name, ...old.pullRequest }];
  delete old.pullRequest;
  for (const phase of record.plan ?? []) phase.repositories ??= [];
  record.schemaVersion = SCHEMA_VERSION;
  return record;
}

/** The rows a default can hold whose value isn't the one Kiln ships; an audit limit of 0 is kept on its PRD and never counts. */
function differsFromShipped(settings: Settings): SavableRowKey[] {
  const values = { waitAtEarlyReview: settings.waitAtEarlyReview !== false, phasesRun: phasesRunOf(settings.phasesRun), auditLoops: loopSettings(settings), resumeAfterUsageLimit: settings.resumeAfterUsageLimit, keepAwake: settings.keepAwake };
  return SAVABLE_ROWS.filter(key => { const value = savableValue(values, key); return value !== savableValue(SHIPPED_SETTINGS, key) && !(value === 0 && key.endsWith("_loops")); });
}

/** Schema 23 to 24: the loop settings and ledger as this design counts them (technical design, "Upgrade"). */
function migrateLoops(record: PrdRecord): void {
  const saved = record.settings.auditLoops as (AuditLoopSettings & { afterLastTest?: unknown; afterLastTestSource?: unknown }) | undefined;
  if (saved) { delete saved.afterLastTest; delete saved.afterLastTestSource; }
  // Kiln 1.3.0 read no items from an audit's waiver: reading them now would renumber items later audits relisted or settled by id.
  for (const activity of record.completionAudits?.activities ?? []) if (activity.waivedResult) activity.itemsUnread = true;
  if (record.startedAt === undefined) return;
  const old = record.auditLoops as { epochs?: { kind: string; at: string; cause: string; loopsBefore: number }[] } | undefined;
  const ledger = rebuiltLedger(record, old?.epochs, record.startedAt);
  const limits = saved ?? defaultLoopSettings();
  const pr = record.activities?.find(activity => activity.kind === "final_delivery");
  const at = record.phases[PR_PHASE_KEY]?.sessionIds.length ? pr?.createdAt ?? record.completedAt ?? record.startedAt : record.completedAt;
  if (at !== undefined) ledger.atPullRequest = { at, deliveryLimit: limits.deliveryLimit, testLimit: limits.testLimit };
  record.auditLoops = ledger;
}

/** A migrated billing hold's rows, as the snapshot built them before schema 19: the retained stop's or wait's rows, then Billing approval. */
function holdChecks(record: PrdRecord, hold: NonNullable<BillingState["hold"]>): CheckResult[] {
  const facts = record.phases[hold.phaseKey];
  return [...(facts?.stop?.checks ?? facts?.wait?.checks ?? []), { name: "Billing approval", passed: false, facts: [hold.reason] }];
}

function assertWaivers(waivers: unknown): void {
  if (waivers === undefined) return;
  if (!Array.isArray(waivers) || !waivers.every(w => w && typeof w === "object" && typeof w.waiverId === "string" && Number.isFinite(Date.parse(w.at)) && typeof w.activityKey === "string" && ["completed", "continued"].includes(w.effect) && Array.isArray(w.items) && Array.isArray(w.checks) && w.source && ["browser", "command_line"].includes(w.source.via))) throw new Error("Malformed waiver record.");
}

/**
 * The stop, wait or billing hold a launch is about to end, and a preflight's items, held out of the live record
 * while the launch starts (Kiln Run It Again, "One predicate"): every screen and command reads an
 * ordinary start, and every save still writes them, so a Kiln that ends before the session has its
 * work finds them again.
 */
export interface WithheldEnd extends Pick<PhaseFacts, "stop" | "wait"> { hold?: BillingHold; admitted?: boolean; items?: { activity: PreflightActivity; result: NonNullable<PreflightActivity["result"]> } }
const withheldEnds = new WeakMap<PhaseFacts, WithheldEnd>();

/** What a starting launch holds back for these facts; a stop, wait or completion recorded since has taken its place. */
export function withheldEnd(facts: PhaseFacts | undefined): WithheldEnd | undefined {
  if (facts && (facts.stop || facts.wait || facts.doneAt)) withheldEnds.delete(facts);
  return facts && withheldEnds.get(facts);
}

export function withholdEnd(facts: PhaseFacts, preflight?: PreflightActivity): void {
  const items = preflight?.result?.outcome === "items" ? { activity: preflight, result: preflight.result } : undefined;
  if (!facts.stop && !facts.wait && !items) return;
  const { stop, wait } = facts;
  delete facts.stop; delete facts.wait;
  if (items) delete items.activity.result;
  withheldEnds.set(facts, { ...withheldEnds.get(facts), ...(stop ? { stop } : {}), ...(wait ? { wait } : {}), ...(items ? { items } : {}) });
}

/** The same for a billing hold, at each launch of a series: `admitted` once billing let one of them through. */
export function withholdBillingHold(facts: PhaseFacts, billing: BillingState, admitted: boolean): void {
  const held = withheldEnd(facts); const hold = billing.hold ?? held?.hold;
  if (!hold) return;
  delete billing.hold;
  withheldEnds.set(facts, { ...held, hold, admitted: admitted || !!held?.admitted });
}

/** The launches are over, whatever came of them, and with them a billing hold that let one through. Whether there was one. */
export function dropAdmittedHold(facts: PhaseFacts | undefined): boolean {
  const held = withheldEnd(facts);
  if (!held?.hold || !held.admitted) return false;
  delete held.hold;
  return true;
}

/** The launch began: the next save drops what it held back. */
export function dropWithheldEnd(facts: PhaseFacts | undefined): boolean { return !!facts && withheldEnds.delete(facts); }

/** The launch was called off: what it held back stands again as it was. Whether anything did. */
export function restoreWithheldEnd(facts: PhaseFacts | undefined, billing: BillingState | undefined): boolean {
  const held = withheldEnd(facts);
  if (!facts || !held) return false;
  withheldEnds.delete(facts);
  const { items, hold, stop, wait } = held;
  Object.assign(facts, { ...(stop ? { stop } : {}), ...(wait ? { wait } : {}) });
  if (hold && billing) billing.hold ??= hold;
  if (items) items.activity.result ??= items.result;
  return true;
}

/** The record as it is saved: with what each starting launch holds back. */
function savedRecord(record: PrdRecord): PrdRecord {
  const held = Object.entries(record.phases).flatMap(([key, facts]) => { const end = withheldEnd(facts); return end ? [{ key, facts, end }] : []; });
  if (!held.length) return record;
  const items = held.flatMap(({ end }) => end.items ?? []);
  const hold = held.find(({ end }) => end.hold)?.end.hold;
  return {
    ...record,
    phases: { ...record.phases, ...Object.fromEntries(held.map(({ key, facts, end: { stop, wait } }) => [key, { ...facts, ...(stop ? { stop } : {}), ...(wait ? { wait } : {}) }])) },
    ...(hold && record.billing && !record.billing.hold ? { billing: { ...record.billing, hold } } : {}),
    ...(items.length && record.preflight ? { preflight: { ...record.preflight, activities: record.preflight.activities.map(activity => { const one = items.find(item => item.activity === activity); return one && !activity.result ? { ...activity, result: one.result } : activity; }) } } : {}),
  };
}

export function writePrdRecord(stateDirectory: string, record: PrdRecord): void {
  assertContinuationState(record.continuation);
  assertPreflightState(record.preflight);
  assertPreparationState(record.preparation);
  if (record.schemaVersion > SCHEMA_VERSION) throw new NewerSchemaError("Update Kiln before writing this record.");
  assertBillingState(record.billing, record.executionId);
  assertModelChoices(record.settings.modelChoices);
  writeDurableMetadata(prdRecordPath(stateDirectory), savedRecord(record));
}

const HANDOFFS: readonly unknown[] = ["preparing", "send_intent", "confirmed", "not_started", "unconfirmed_cleared"];

/** Refuses a record whose launch facts Kiln can't act on, so no launch is judged or repeated from them. */
function assertLaunchFacts(record: SessionRecord): void {
  const link = record.relaunchOf;
  if (link && (typeof link.sessionId !== "string" || !link.sessionId || link.sessionId === record.sessionId || !Number.isSafeInteger(link.run) || link.run < 0 || link.reason !== undefined && link.reason !== "next_slot" && link.reason !== "ended_before_began")) throw new Error("Malformed relaunch link.");
  for (const run of record.runs) {
    if ((run.launchTry === undefined) !== (run.seriesId === undefined) || run.launchTry !== undefined && (!Number.isSafeInteger(run.launchTry) || run.launchTry < 1 || run.launchTry > LAUNCH_TRIES || typeof run.seriesId !== "string" || !run.seriesId)) throw new Error("Malformed launch series.");
    if (run.handoff !== undefined && !HANDOFFS.includes(run.handoff)) throw new Error("Malformed launch handoff.");
    const prior = run.priorTranscript;
    if (prior && prior.exists !== false && (prior.exists !== true || typeof prior.path !== "string" || !Number.isSafeInteger(prior.size) || !/^[a-f0-9]{64}$/.test(prior.sha256) || !Array.isArray(prior.subagents))) throw new Error("Malformed saved-conversation baseline.");
  }
}

export function readSessionRecord(stateDirectory: string, phaseKey: string, sessionId: string): SessionRecord | undefined {
  const record = readJson<SessionRecord>(join(sessionDirectory(stateDirectory, phaseKey, sessionId), "session.json"));
  if (!record) return undefined;
  if (record.schemaVersion > SCHEMA_VERSION) throw new NewerSchemaError("This session needs a newer Kiln. Update Kiln.");
  if (record.schemaVersion < 4) record.agentId = "claude_code";
  assertAgent(record.agentId);
  if (!Array.isArray(record.runs)) throw new Error("Malformed session runs.");
  for (const run of record.runs) {
    const control = run.control;
    if (control && (typeof control.operationId !== "string" || !control.operationId || typeof control.attemptId !== "string" || !control.attemptId || !/^[a-f0-9]{64}$/.test(control.promptDigest) || control.submitted !== undefined && typeof control.submitted !== "boolean" || control.delivered !== undefined && typeof control.delivered !== "boolean")) throw new Error("Malformed session control correlation.");
  }
  assertLaunchFacts(record);
  record.schemaVersion = SCHEMA_VERSION;
  return record;
}

export function writeSessionRecord(stateDirectory: string, record: SessionRecord): void {
  if (record.schemaVersion > SCHEMA_VERSION) throw new NewerSchemaError("Update Kiln before writing this session.");
  assertLaunchFacts(record);
  const phaseKey = sessionStorageKey(record);
  writeDurableMetadata(join(sessionDirectory(stateDirectory, phaseKey, record.sessionId), "session.json"), record);
}

export function sessionStorageKey(record: Pick<SessionRecord, "kind" | "phaseId" | "activityId">): string {
  if (record.kind === "delivery_audit" || record.kind === "test_audit") {
    if (!record.activityId || !/^[a-zA-Z0-9-]+$/.test(record.activityId)) throw new Error("Audit session needs a safe activity identity.");
    return `audit-${record.activityId}`;
  }
  if (record.kind === "preflight") {
    if (!record.activityId || !/^[a-zA-Z0-9-]+$/.test(record.activityId)) throw new Error("Preflight session needs a safe activity identity.");
    return preflightKey(record.activityId);
  }
  if (record.kind === "merge") return MERGE_KEY;
  return record.kind === "pull_request" ? PR_PHASE_KEY : record.phaseId;
}
