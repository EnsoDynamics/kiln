import { cardAnswer, pausedAnswer, pullRequestAnswer, stopAnswer, terminalFields } from "./terminal-facts.js";
import { allHolds } from "../live/holds.js";
import { rowSkipsLine, stepsOn, type RowSkips } from "../state/optional-steps.js";
/** Why a row's latest launch ran, or would have run, where it did, when its model already forecasts the next one (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04). */
const launchDecisionFacts = (row: PhaseView) => {
  const { fallback, claudeCodeMissing, substituteSlot, savedPrimary, unlaunched } = row.launchDecision ?? row.details ?? {};
  if (row.model?.state === "ran_on" || row.model?.state === "running_on" || !fallback && !claudeCodeMissing) return {};
  return { launch_decision: { fallback, claudeCodeMissing, substituteSlot, savedPrimary, unlaunched } };
};
/** A row's skips as `kiln status` gives them, with the line the page shows (Kiln Optional Implementation Steps AC-BOT-02). */
const skipsFacts = (skips: RowSkips | undefined) => skips ? { when: skips.when, steps: skips.steps, ran_anyway: skips.ranAnyway, line: rowSkipsLine(skips) } : null;
/** The current phase's progress steps, as its card shows them (AC-SHOW-01, AC-SHOW-02). */
const stepFacts = (steps: { name: string; state: string; startedAt?: string; askedToSkip?: true }[] | undefined) => steps?.map(step => ({ name: step.name, state: step.state, started_at: step.startedAt ?? null, asked_to_skip: step.askedToSkip === true }));
import { startPath, writtenDirectory } from "../requirements/run-path.js";
import { agentsInPlay, everyThreshold, fallsBackWords, LEGACY_THRESHOLD_AGENTS, sharedThreshold, type Thresholds } from "../models/thresholds.js";
import { runLine } from "./run-line.js";
import { phasesRunOf } from "../state/phases-run.js";
import { recordedWorkName } from "../engine/run-facts.js";
import { headerLine } from "../engine/run-words.js";
import { planWaitLine, runsAloneWhy } from "../engine/parallel-view.js";
import { AGENT_NAMES, type AgentId } from "../state/records.js";
import { reviewedCodexHome } from "../billing/provider-terms.js";
import { environmentRoutesClaudeElsewhere } from "../billing/inspection.js";
import { cursorApiConnection } from "../billing/cursor.js";
import { reviewFacts } from "./review-repositories.js";
import { judgedPhase, readPlanAt, recordedPlan } from "../engine/plan-reading.js";
import { notStartedChoice } from "../engine/activity-models.js";
import { modelDefaultsPath, prdSettingsPath, settingsRevision } from "../models/model-defaults.js";
import type { ActivityChoice, ModelList } from "../models/resolver.js";
import type { Effort } from "../state/records.js";
import { activityKeyKind, RUN_KEY } from "../state/activity-keys.js";
import { recordedAuditName } from "../audit/audit-names.js";
import { AuditStore, hashBytes } from "../audit/storage.js";
import { offlineView } from "./offline-view.js";
import { pausingStatusText } from "../live/pause-now.js";
import { messageReceiptLabel } from "../live/target.js";
import { expandHome } from "../engine/worktree-setup.js";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { cursorModelArguments } from "../session/cursor-admission.js";
import { dirname, join } from "node:path";
import { recentSavedOutput } from "./logs.js";
import { readWork, retainedAliases } from "./private-state.js";
import { writeDurableMetadata } from "./durable-file.js";
import { sessionStorageKey } from "../state/records.js";
import type { SessionRecord } from "../state/records.js";
import { antigravityConversationExists } from "../agents/antigravity-conversation.js";
import type { OutputLine } from "../session/session-output.js";
import type { Timing } from "../session/timing.js";
import type { Engine, HeldInstruction } from "../engine/engine.js";
import { processConfirmed } from "../engine/lane.js";
import type { TakeoverHold } from "../live/target.js";
import type { HeldBy } from "./held-instruction.js";
import { antigravityResumeArguments, newSessionCommand, reopenCommand } from "../engine/terminal-commands.js";
import { buildSnapshot, refusedActionsOf, type AgentView, type PhaseView, type Snapshot, type LimitView } from "../engine/snapshot.js";
import { freshSessionPrompt, resumePrompt, auditRecoveryPrompt, pullRequestSessionPrompt, codexSessionPrompt } from "../session/prompts.js";
import { claudeHistoryAvailability } from "../session/transcripts.js";
import { CodexHistoryRpc } from "../session/codex-history-rpc.js";
import { writeJsonAtomically } from "../state/state-files.js";
import { retainsAttempt } from "../models/start-line.js";
import type { BillingView } from "../billing/authority.js";
import { publicProvenance, publicUsage, publicBillingSummary, publicCredits, fieldAvailability } from "./public-facts.js";
import { ownResult } from "./spool.js";
import type { AgentAccount } from "../agents/metadata.js";
import { privateJson, privateBytes, deadlineCheck, safeSelector, type SavedWork } from "./private-state.js";
import { chooseSession, readHistory, readInspectionSession, newestSession, workingDirectoryAvailable, type Conversation, type History } from "./history.js";
import { commandText, ControlFailure, errorFact, result, type ControlError, type Result } from "./result.js";
import { latestActivity, type ActivityObservation } from "./activity.js";
import { markCompletePreview, NEW_COMMAND_ID, progressRows, projectCheck, projectPersonItem, type AuditWaiverReader, type ProgressRow } from "./waiver-facts.js";
import { checkCounts, effectiveRecordedClosed, type AuditWaiverResult } from "../engine/waivers.js";
import type { CheckResult } from "../state/records.js";
import { statusCompatibility } from "../engine/compatibility-notices.js";
import { checkFoldersSync, type FolderCheck } from "../engine/folder-check.js";
import { findExecutable } from "../platform/helper-process.js";
import { commandContracts } from "./help.js";
import { displayPath } from "../engine/worktree-setup.js";
import { kindClosed, limitFloor, limitOf, limitsInForce, loopSettings, loopsUsed, ranByHand } from "../state/audit-loops.js";
import type { AuditLoopsView } from "../engine/loop-view.js";
import { afterDeliveryFacts, continuationFacts, deliveredFacts } from "./delivered-facts.js";
import { questionLabel, recordLabelSet, repositoryDetails } from "../engine/plan-repositories.js";
import { agentMessage } from "../session/run-verdict.js";

export const PLANNED_CONTROLS = ["reply", "resume", "carry-on", "start-again", "run-audit-again", "verify-and-advance", "request-pause", "cancel-pause", "continue", "start-build", "feedback", "check-again", "waive-and-advance", "settings", "message", "take-over", "reset", "locate-repository", "merge", "exit", "cancel-exit", "stop-waiting", "check-for-new-phases", "continue-with-phases", "handoff", "model"];
/** What each control needs on the command line: most change work under a status token and command ID; checking for new phases takes neither (AC-BOT-01); exit takes at most one of its two modes (Kiln Home Status and Navigation AC-CLI-01). */
const requiredInputs = (name: string, review = false) => name === "settings" && review ? ["PRD-path", "[--repository <address path> --base-branch <branch>]", "--only-if-status-matches", "--command-id"] : name === "model" ? ["PRD-path", "--phase | --stage | --audits | --preflight | --pull-request", "--agent --model [--effort] | --use-default", "--only-if-status-matches", "--command-id"] : name === "run-audit-again" ? ["PRD-path", "[--message-file | --message-from-stdin]", "[--agent --model [--effort]]", "--only-if-status-matches", "--command-id"] : name === "check-for-new-phases" || name === "handoff" ? ["PRD-path"] : name === "locate-repository" ? ["PRD-path", "address-path", "folder", "--only-if-status-matches", "--command-id"] : name === "continue-with-phases" ? ["PRD-path", "--proposal | --branch | --new-branch", "--only-if-status-matches", "--command-id"] : name === "exit" ? ["PRD-path", "[--after-current-step | --now]", "--only-if-status-matches", "--command-id"] : ["PRD-path", "--only-if-status-matches", "--command-id"];
interface Instructions { continuation_prompt: string | null; fresh_session_instructions: { command: string; prompt: string } | null }
export interface InspectionCache { version: 1; execution_id: string; observed_at: string; snapshot: Snapshot; last_activity?: ActivityObservation; handoffs?: Record<string, Instructions> }
function instructionsFor(engine: Engine, selected: Conversation, view: Snapshot): Instructions {
  const session = selected.record; const cwd = engine.workingDirectoryOf(session);
  const current = view.needsYou?.sessionId === session.sessionId ? view.needsYou : undefined;
  if (current) return { continuation_prompt: current.resumePrompt ?? null, fresh_session_instructions: current.freshSessionCommand ? { command: current.freshSessionCommand, prompt: current.freshSessionPrompt } : null };
  const run = session.runs.at(-1); const plan = engine.record.plan?.find(p => p.id === selected.phase);
  const task = engine.auditRecoveryTask(selected.phase, cwd);
  const fresh = task ? auditRecoveryPrompt(task, engine.deliveryAuthority())
    : session.kind === "pull_request" ? pullRequestSessionPrompt({ deliveryAuthority: engine.deliveryAuthority(), featureName: engine.paths.featureName, prdFile: engine.pathFrom(cwd, engine.prdFile()), branch: engine.record.settings.featureBranch,
      repositories: engine.pullRequestRepositories().map(r => ({ name: r.name, github: r.github, worktreePath: expandHome(r.worktreePath), baseBranch: r.baseBranch, isPrd: r.kind === "prd" })), deliveryBlock: engine.deliveryBlockNow() })
    : plan ? freshSessionPrompt(engine.phasePromptValues(plan.file, cwd, session.phaseId), true) : null;
  const providerFresh = fresh && session.agentId === "codex" && session.kind === "phase" && session.codex ? codexSessionPrompt(fresh, session.codex.launchIntent.skills) : fresh;
  return {
    continuation_prompt: resumePrompt({ agentId: session.agentId ?? "claude_code", endedOnItsOwn: !!run?.endedAt && run.interruptedBy !== "kiln_stopped", ...(run?.interruptedBy && run.interruptedBy !== "kiln_stopped" ? { cause: run.interruptedBy } : {}), time: run?.endedAt ?? run?.startedAt ?? session.createdAt, deliveryAuthority: engine.deliveryAuthority(selected.phase), ...(session.kind === "requirements" ? { requirementsStage: true } : task ? { auditTask: task } : plan ? { phaseDoc: engine.pathFrom(cwd, `${writtenDirectory(engine.record)}/${plan.file}`, engine.placeOf(selected.phase).prdWorktree), skipSteps: engine.skipStepsOf(selected.phase), ...engine.parallelResume(selected.phase) } : {}) }),
    fresh_session_instructions: providerFresh ? { command: newSessionCommand(session.agentId ?? "claude_code", cwd, session.cursor?.launchSpec ?? ""), prompt: providerFresh } : null,
  };
}
/** Reuse the browser's presentation/eligibility without loading whole transcripts for status. */
function inspectionReader(engine: Engine, deadline: number): Engine {
  const work = { ...readWork(dirname(dirname(engine.stateDirectory)), engine.stateDirectory), record: engine.record };
  const tails = new Map<string, OutputLine[]>();
  const tail = (s: SessionRecord) => {
    if (!tails.has(s.sessionId)) {
      if (tails.size >= 4) tails.delete(tails.keys().next().value!);
      tails.set(s.sessionId, recentSavedOutput(work, sessionStorageKey(s), s.sessionId, 10, deadline) as OutputLine[]);
    }
    return tails.get(s.sessionId)!;
  };
  const sessionRecord = (phase: string, id: string): SessionRecord | undefined => {
    if (!safeSelector(phase) || !safeSelector(id)) return undefined;
    let session: SessionRecord;
    try { session = readInspectionSession(work, phase, id, deadline); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw error; }
    return session;
  };
  const bounded = new Proxy(engine, { get(target, name, receiver) {
    deadlineCheck(deadline);
    if (name === "sessionRecord") return sessionRecord;
    if (name === "transcriptMissing") return (session: SessionRecord) => (session.agentId === "codex" || session.agentId === "cursor" || session.agentId === "antigravity") ? target.transcriptMissing(session) : !claudeHistoryAvailability(target.environment, session.sessionId, deadline).available;
    if (name === "current" && target.current?.session) {
      const current = target.current; const saved = sessionRecord(current.phaseKey, current.session!.sessionId);
      if (!saved) throw new ControlFailure("state_unavailable", "The active inspection session is unavailable.");
      return { ...current, session: saved, latestLine: tail(saved).at(-1) };
    }
    if (name === "outputLines") return tail;
    if (name === "runLastOutputAt") return (session: SessionRecord, index: number) => {
      const run = session.runs[index]; const next = session.runs[index + 1];
      return tail(session).filter(l => run && l.at >= run.startedAt && (!next || l.at < next.startedAt)).at(-1)?.at;
    };
    const value = Reflect.get(target, name, receiver) as unknown;
    return typeof value === "function" ? value.bind(receiver) : value;
  } });
  return bounded;
}
export function inspectionSnapshot(engine: Engine, deadline = Date.now() + 5000): Snapshot {
  const bounded = inspectionReader(engine, deadline);
  const store = new AuditStore(engine.stateDirectory);
  const root = dirname(dirname(engine.stateDirectory));
  const auditStore = { read<T>(id: string): T {
    const bytes = privateBytes(root, store.path(id), deadline);
    if (hashBytes(bytes) !== id) throw new ControlFailure("state_unavailable", "Retained audit evidence integrity is unavailable.");
    const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as T;
    deadlineCheck(deadline); return parsed;
  } };
  // Whether the run works is read from this snapshot's own status line, never from a second snapshot.
  const snapshot = bounded.readingWork(() => buildSnapshot(bounded, undefined, { includeTiming: false, output: session => bounded.outputLines(session), auditStore }), built => runLine(bounded, built).working);
  deadlineCheck(deadline); return snapshot;
}
export function cacheSnapshot(engine: Engine, snapshot: Snapshot): void {
  const work = { ...readWork(dirname(dirname(engine.stateDirectory)), engine.stateDirectory), record: engine.record };
  const history = readHistory(work);
  try {
  const handoffs = Object.fromEntries(history.sessions.map(s => [s.id, instructionsFor(engine, s, snapshot)]));
  const last = latestActivity(work, history, snapshot);
  writeJsonAtomically(join(engine.stateDirectory, "inspection-view.json"), { version: 1, execution_id: engine.record.executionId, observed_at: new Date().toISOString(), snapshot, last_activity: last.activity, handoffs });
  } finally { history.dispose(); }
}
/** Called only during controller startup, while kiln run owns its exclusive PRD lock. */
export function bindExecutionAliases(engine: Engine): void {
  const work = readWork(dirname(dirname(engine.stateDirectory)), engine.stateDirectory);
  const aliases = [...new Set([...retainedAliases(work).filter(path => !path.endsWith("-prd.md")), work.canonical, join(expandHome(engine.record.settings.worktreePath), startPath(engine.record))])];
  writeDurableMetadata(join(engine.stateDirectory, "inspection-aliases.json"), { version: 1, execution_id: engine.record.executionId, canonical: work.canonical, aliases: aliases.map(path => ({ path, provenance: "git_resolved_at_controller_start" })) });
}

/** Called under the controller's exclusive PRD lock at startup or execution rotation. */
export function bindLegacySessions(engine: Engine): void {
  const bindings: Record<string, string> = {};
  for (const [phase, facts] of Object.entries(engine.record.phases)) for (const id of facts.sessionIds) {
    let session: SessionRecord | undefined;
    try { session = engine.sessionRecord(phase, id); } catch { continue; }
    if (session && (!session.executionId || session.executionId === engine.record.executionId) && session.createdAt >= (engine.record.startedAt ?? "") && session.sessionId === id) bindings[`${phase}/${id}`] = session.createdAt;
  }
  const path = join(engine.stateDirectory, "inspection-bindings.json");
  writeJsonAtomically(path, { version: 1, execution_id: engine.record.executionId, sessions: bindings });
}
function cached(work: SavedWork, deadline = Date.now() + 5000): InspectionCache | null {
  const path = join(work.directory, "inspection-view.json");
  if (!existsSync(path)) return null;
  const saved = privateJson<InspectionCache>(work.root, path, deadline);
  if (saved.version !== 1 || saved.execution_id !== work.record.executionId) throw new ControlFailure("state_unavailable", "Saved inspection snapshot does not match this execution.");
  const stop = saved.snapshot.needsYou;
  if (stop) {
    const retired = stop.outside !== undefined || stop.checks.some(check => check.name === "Stayed in the workspace");
    stop.checks = stop.checks.filter(check => check.name !== "Stayed in the workspace");
    delete stop.outside;
    if (retired) {
      // Do not rewrite a cached prompt that can contain the person's exact reply.
      // The controller regenerates these instructions from current requirements on restart.
      delete stop.resumePrompt;
      stop.freshSessionPrompt = "";
      if (stop.sessionId && saved.handoffs) delete saved.handoffs[stop.sessionId];
    }
  }
  for (const phase of [...saved.snapshot.phases ?? [], ...saved.snapshot.activities ?? []]) if (phase.audit) phase.audit.checks = phase.audit.checks.filter(check => check.name !== "Stayed in the workspace");
  return saved;
}
export function accountFacts(work: SavedWork, snapshot: Snapshot | undefined, reachable: boolean, history: History): Record<string, unknown> {
  const cache = snapshot ? null : cached(work); const view = snapshot ?? cache?.snapshot;
  // The agent of the activity status reports takes today's fields; every other needed agent is listed after it (Kiln Phase Model Tiers, "Command line").
  const needed = (view?.agents ?? []).filter(entry => entry.neededBy.activities.length > 0 || entry.neededBy.fallbackOnly);
  const reported = needed.find(entry => entry.inUse);
  const observed = (value: unknown, at: string | null, reason: string | null, stale = false) => ({ value: value ?? null, observed_at: at, state: value == null ? "unavailable" : stale || !reachable ? "stale" : "current", reason: reason ?? (!reachable ? "Controller disconnected; last-known observation." : null) });
  const lastSession = history.complete ? newestSession(history, true)?.record : undefined;
  const lastRun = lastSession?.runs.at(-1);
  // Global lastLaunch can be saved before the next durable dispatch checkpoint.
  // Only the selected attempt's own dated observations establish its provenance.
  // Legacy run.account has no observation time or plan and cannot supply these.
  const attemptAccount = (lastRun?.codex?.account ? publicProvenance(lastRun.codex.account) : null) ?? (lastRun?.billing ? publicBilling(lastRun.billing, !reachable) : null);
  const attemptAt = lastRun?.codex?.account?.at ?? lastRun?.billing?.observedAt ?? null;
  const fallback = view?.settings?.models?.fallback;
  // The fallback setting is in force only while models are picked for each phase: one model has no fallback (Kiln Model Modes AC-MODE-03).
  const inForce = !!fallback?.enabled && view?.settings?.models?.mode !== "one_model";
  // Limits are marked against the threshold only while the threshold setting is in force; a snapshot saved before the setting had three values reads its switch.
  const thresholdInForce = inForce && (fallback.use === undefined || fallback.use === "threshold");
  const facts = (entry: AgentView | undefined) => {
    if (!entry) {
      const reason = "No activity is current or next.";
      return { next_attempt: observed(null, null, reason), usage: observed(null, null, reason), recovery: observed(null, null, reason), billing: billingFacts(undefined, undefined, reachable, reason) };
    }
    const account = entry.account;
    const next = account && (account.agentId !== "codex" || account.email || account.accountId || account.routingAccountId) ? publicAccount(account, !reachable || !!account.stale) : null;
    const usageAt = account?.limitsObservedAt ?? null;
    return {
      ...(entry.agentId === "cursor" ? { model_usage: [...new Map(entry.spendingRoutes?.map(route => [route.model, route])).values()].map(route => ({
        model: route.model, usage: observed(route.meter ? { label: route.meter.label, percent: route.meter.percent } : null, route.meter?.observedAt ?? null, route.meter ? null : "Applicable usage unknown.", !reachable),
      })) } : {}),
      next_attempt: observed(next, account?.updatedAt ?? null, account?.error ?? entry.readinessErrors?.join(" ") ?? (!next ? "Current provider identity is unavailable." : null), account?.stale || !!account?.error),
      usage: observed(usageAt ? account?.limits.map(limit => ({ ...(publicUsage(limit) as object), ...(thresholdInForce ? { over_threshold: (limit as { overThreshold?: true }).overThreshold === true } : {}) })) : null, usageAt, account?.limitsError ?? account?.limitsUnavailable ?? (!usageAt ? "Dated usage for this account is unavailable." : account?.limitsStale ? "Usage was retained without a fresh usage read." : null), account?.limitsStale || account?.stale || !!account?.limitsError),
      recovery: observed(account?.codexUsageObservedAt ? account.codexUsage : null, account?.codexUsageObservedAt ?? null, account?.error ?? (account?.codexUsage ? null : "No provider recovery permission was observed."), account?.codexUsageStale ?? account?.stale),
      billing: billingFacts(entry.billing, account, reachable),
    };
  };
  return {
    agent: reported?.agentId ?? null,
    last_attempt: observed(attemptAccount, attemptAt, !history.complete ? "Saved attempt history is incomplete; last-attempt account provenance is unavailable." : attemptAccount ? null : "Dated account provenance was not recorded for the last attempt."),
    original_attempt: observed(lastSession?.codex?.originalAccount ? publicProvenance(lastSession.codex.originalAccount) : null, lastSession?.codex?.originalAccount?.at ?? null, lastSession?.codex?.originalAccount ? null : "Original account provenance unavailable."),
    ...facts(reported),
    other_agents: needed.filter(entry => entry !== reported).map(entry => ({ agent: entry.agentId, ...facts(entry) })),
    ...(inForce ? { fallback: { enabled: true, ...(fallback.use === undefined ? {} : { use: fallback.use }), ...publicThresholds(fallback) } } : {}),
    resume_after_usage_limit: work.record.settings.resumeAfterUsageLimit,
    // Every signed-in account as the Accounts card shows it, only from the live controller's snapshot (Kiln Accounts and Usage AC-CLI-01).
    ...(reachable && snapshot ? { accounts: snapshot.accounts.entries.map(publicAccountEntry) } : {}),
  };
}

/**
 * One Accounts card entry as `kiln account` reports it (Kiln Accounts and Usage, "Command line"):
 * the agent, its tag, identity and plan, each limit with its percent and reset or its state, the
 * threshold, how it is billed, when it was read and a failed reading's times.
 *
 *   publicAccountEntry(entry)
 *   // { agent: "codex", agent_name: "Codex", tag: "fallback", slot: 1, identity: "sam@acme.example", plan: "Pro plan", usage: "read", limits: [{ label: "5-hour", state: "read", percent: 12, resets_at, resets_on: null, near: false, past_threshold: false }], threshold: 95, billing: "ChatGPT plan. …", read_at, failed: null, reading: false, problem: null, usage_problem: null, separate_charges: null }
 */
export function publicAccountEntry(entry: Snapshot["accounts"]["entries"][number]): Record<string, unknown> {
  const separate = entry.billing?.separate;
  return {
    agent: entry.agentId, agent_name: entry.agent, tag: entry.tag, slot: entry.slot ?? null,
    identity: entry.identity ?? null, plan: entry.plan ?? null, usage: entry.usage,
    limits: entry.limits.map(limit => ({ label: limit.label, state: limit.state, percent: limit.percent ?? null, resets_at: limit.resetsAt ?? null, resets_on: limit.resetsOn ?? null, near: limit.near, past_threshold: limit.past === true, ...(limit.scope?.by === "group" ? { group: limit.scope.name } : {}) })),
    threshold: entry.threshold ?? null, ...(entry.rule ? { falls_back: fallsBackWords(entry.rule.own, entry.rule) } : {}), ...(entry.phases !== undefined ? { phases: entry.phases } : {}), billing: entry.billingLine ?? null,
    read_at: entry.readAt ?? null, failed: entry.failed ? { at: entry.failed.at, last_good_at: entry.failed.lastGoodAt ?? null } : null, reading: entry.reading === true,
    problem: entry.problem ?? null, no_account: entry.noAccount ? { reason: entry.noAccount.reason, remedy: entry.noAccount.remedy } : null, usage_problem: entry.usageProblem ?? null,
    separate_charges: separate ? { terms: separate.terms, used_by: separate.usedBy, accepted_at: separate.accepted?.at ?? null } : null,
  };
}
/**
 * Each agent's threshold as a status reports it, and the one threshold only while every agent's is
 * the same among the agents in play (Kiln Antigravity CLI technical design, "Limits"). A snapshot
 * saved before each agent had its own threshold held one, which was the three older agents'.
 *
 *   publicThresholds({ thresholds: { claude_code: 95, codex: 95, cursor: 80, antigravity: 95 } })  // { thresholds: { …, cursor: 80, … } }
 *   publicThresholds({ threshold: 90 })   // { thresholds: { claude_code: 90, codex: 90, cursor: 90, antigravity: 95 }, threshold: 90 }
 */
export function publicThresholds(fallback: { thresholds?: Partial<Thresholds>; threshold?: number; antigravityInPlay?: true }): { thresholds: Thresholds; threshold?: number } {
  // An old snapshot's single threshold was Claude Code's, Codex's and Cursor CLI's; Antigravity CLI's is its default (AC-CHOOSE-07).
  const thresholds = everyThreshold(fallback.thresholds ?? (fallback.threshold === undefined ? {} : Object.fromEntries(LEGACY_THRESHOLD_AGENTS.map(agentId => [agentId, fallback.threshold]))));
  const shared = sharedThreshold(thresholds, agentsInPlay(!!fallback.antigravityInPlay));
  return { thresholds, ...(shared === undefined ? {} : { threshold: shared }) };
}
function publicBilling(b: import("../billing/inspection.js").BillingSummary | undefined, stale = false): unknown {
  if (!b) return null;
  const summary = publicBillingSummary(b, stale);
  return { ...summary, agent: b.agentId, account_id: b.accountId ?? null };
}
function billingFacts(view: BillingView | undefined, account: AgentAccount | undefined, reachable: boolean, unavailableReason?: string): unknown {
  const observation = (value: unknown, at?: string, reason?: string, stale = false) => ({ value: value ?? null, observed_at: at ?? null,
    state: value == null || !at ? "unavailable" : !reachable || stale ? "stale" : "current",
    reason: reason ?? (!at || value == null ? "Dated billing observation is unavailable." : !reachable ? "Controller disconnected; last-known billing observation." : null) });
  const next = view?.next;
  const codex = next?.agentId === "codex";
  const unavailable = codex && (!account || !!account.error && !account.stale);
  const summaryFields = (summary: BillingView["lastLaunch"]) => summary ? { ...summary, ...publicBillingSummary(summary, !reachable) } : {};
  return { ...(view ? { executionId: view.executionId, pending: view.pending } : {}), observed_at: next?.observedAt ?? null, state: !next || unavailable ? "unavailable" : !reachable || account?.stale || view?.pending ? "stale" : "current",
    reason: !next || unavailable ? unavailableReason ?? "Current billing observation is unavailable." : !reachable ? "Controller disconnected; last-known billing observation." : account?.error ?? (view?.pending ? "Billing refresh is pending; previous observation retained." : null),
    next: { ...summaryFields(next), ...observation(unavailable ? null : publicBilling(next, !reachable), next?.observedAt, codex ? account?.error : undefined, account?.stale || view?.pending), canApprove: reachable ? next?.canApprove ?? false : false, canClear: reachable ? next?.canClear ?? false : false },
    lastLaunch: { ...summaryFields(view?.lastLaunch), ...observation(publicBilling(view?.lastLaunch, !reachable), view?.lastLaunch?.observedAt) },
    hold: { ...(view?.hold ? { ...view.hold, observed: publicBillingSummary(view.hold.observed, !reachable) } : {}), ...observation(view?.hold ? { phase_key: view.hold.phaseKey, action: view.hold.action, session_id: view.hold.sessionId ?? null, reason: view.hold.reason, observed: publicBilling(view.hold.observed, !reachable) } : null, view?.hold?.at), ...(view?.hold ? { reason: view.hold.reason, observation_reason: !reachable ? "Controller disconnected; last-known billing hold." : null } : {}) },
    canLaunch: reachable ? view?.canLaunch ?? false : false };
}
function publicAccount(a: AgentAccount, stale = false): unknown {
  return { agent: a.agentId ?? null, email: a.email ?? null, account_id: a.accountId ?? a.routingAccountId ?? null, plan: a.plan ?? null, error: a.error ?? null, orgId: a.orgId ?? null, provider: null, credits: publicCredits(a.credits, stale), availability: fieldAvailability({ email: a.email ?? null, account_id: a.accountId ?? a.routingAccountId ?? null, orgId: a.orgId ?? null, plan: a.plan ?? null, credits: a.credits ?? null, provider: null }), identity_availability: a.email || a.accountId || a.routingAccountId ? "known" : "unknown", identity_reason: a.email || a.accountId || a.routingAccountId ? null : "Provider did not report identity; separately known plan and route remain available." };
}
/** Under Pause now with no Kiln running: nothing is being stopped now. */
const PAUSE_UNFINISHED = "Pausing, interrupted: Kiln stopped before the pause finished.";
/** Pure retained projection: nested usage facts cannot stay current after disconnect. */
function retainedLimit(limit: LimitView): LimitView {
  const observation = limit.allowancesObservation;
  const dated = observation && (observation.state === "current" || observation.state === "stale") && observation.observedAt && Number.isFinite(Date.parse(observation.observedAt));
  return { ...limit, allowances: dated ? limit.allowances ?? [] : [], allowancesObservation: dated
    ? { ...observation, state: "stale", reason: observation.reason ?? "Controller disconnected; last-known usage observation." }
    : { observedAt: null, state: "unavailable", reason: "Dated provider usage is unavailable in this saved observation." } };
}
function publicLimit(limit: LimitView, stale = false): Record<string, unknown> {
  const accountFields = { email: limit.account?.email ?? null, plan: limit.account?.plan ?? null, percent: limit.account?.percent ?? null, error: limit.account?.error ?? null, atLimitUntil: limit.account?.atLimitUntil ?? null };
  return { ...limit, account: { ...accountFields, at: limit.account?.at ?? null, state: !limit.account?.at ? "unavailable" : stale ? "stale" : "current", reason: !limit.account?.at ? "Account observation date is unavailable." : stale ? "Controller disconnected; last-known account observation." : null, availability: fieldAvailability(accountFields) }, allowances: limit.allowances?.map(publicUsage) ?? null,
    allowancesObservation: limit.allowancesObservation ?? { observedAt: null, state: "unavailable", reason: "Dated provider usage is unavailable." } };
}

function publicIdentity(view: NonNullable<Snapshot["waiting"]> | NonNullable<Snapshot["needsYou"]>): Record<string, unknown> {
  return { originalAccount: view.originalAccount ? publicProvenance(view.originalAccount) : null, attemptAccount: view.attemptAccount ? publicProvenance(view.attemptAccount) : null };
}
/**
 * The folder check at read time (missing worktree recovery, "The Folder Check"), whether or not a
 * controller is running: never a cached state. Undefined when every folder is the run's worktree.
 */
function failingFolders(record: SavedWork["record"], engine: Engine | undefined, deadline: number): FolderCheck | undefined {
  const env = engine?.environment ?? process.env;
  const git = engine?.gitExecutable ?? findExecutable("git", env) ?? "git";
  const check = checkFoldersSync(git, env, record, deadline);
  return check.passed ? undefined : check;
}
function folderFacts(check: FolderCheck, canonical: string, record: SavedWork["record"]): Record<string, unknown> {
  // Labels and address paths beside the names (find repositories anywhere "kiln status --json").
  const details = repositoryDetails(record);
  const labelled = (name: string) => { const one = details.find(detail => detail.name === name); return { label: one?.label ?? name, address_path: one?.address_path ?? null }; };
  return { checked_at: check.checkedAt, repositories: check.repositories.map(r => ({ name: r.name, ...labelled(r.name), saved_folder: displayPath(r.savedFolder), state: r.state, holds: r.holds ?? null, unknown: r.unknown ?? null })),
    set_up_again: { description: "Open the run with kiln run to see what Kiln still knows and set it up again.", argv: ["kiln", "run", canonical] } };
}
const heldFacts = (held: HeldInstruction | undefined): HeldBy | null => held ? { receipt_id: held.receiptId, command: held.command, origin: held.origin, ...(held.by === undefined ? {} : { by: held.by }), accepted_at: held.at } : null;

export function statusProjection(work: SavedWork, engine?: Engine, full = false, deadline = Date.now() + 5000): Result {
  const folders = failingFolders(engine?.record ?? work.record, engine, deadline);
  if (folders) return folderMissingStatus(work, engine, folders, full, deadline);
  const before = engine ? JSON.stringify(engine.record) : null;
  const cache = engine ? null : cached(work, deadline);
  const statusErrors = [];
  let view: Snapshot | undefined;
  try { view = engine ? inspectionSnapshot(engine, deadline) : cache?.snapshot; }
  catch { statusErrors.push(errorFact("state_unavailable", "The current browser projection could not be assembled; collected saved records remain available below.")); }
  const record = engine?.record ?? work.record;
  const reachable = !!engine;
  if (!reachable && view) view = { ...offlineView(view),
    ...(view.waiting ? { waiting: { ...view.waiting, limit: retainedLimit(view.waiting.limit) } } : {}),
    ...(view.needsYou?.limit ? { needsYou: { ...view.needsYou, limit: retainedLimit(view.needsYou.limit) } } : {}),
  };
  const stop = view?.needsYou;
  // A stop or wait saved before the run couldn't be read again isn't reported as where it stands (Kiln Run It Again, "Command line").
  const checkFailed = record.restartReviewBarrier?.state === "check_failed" ? record.restartReviewBarrier : undefined;
  const savedStop = checkFailed ? undefined : Object.entries(record.phases).find(([, f]) => f.stop);
  const wait = checkFailed ? undefined : Object.entries(record.phases).find(([, f]) => f.wait);
  const phase = view?.feature.currentPhaseId ?? savedStop?.[0] ?? wait?.[0] ?? record.nextActivityKey ?? null;
  const sessionKey = engine?.current?.phaseKey ?? savedStop?.[0] ?? wait?.[0];
  const sessionId = engine?.current?.session?.sessionId ?? (sessionKey ? record.phases[sessionKey]?.sessionIds.at(-1) : undefined);
  let modelSession: SessionRecord | undefined;
  if (sessionKey && sessionId) {
    try { modelSession = readInspectionSession(work, sessionKey, sessionId, deadline); }
    catch { statusErrors.push(errorFact("state_unavailable", "The current session model observation is unavailable.")); }
  }
  const state = view?.feature.state ?? (!record.startedAt ? "not_started" : checkFailed ? "paused" : record.completedAt ? "complete" : savedStop ? "needs_you" : wait ? "waiting" : record.pause.activeSince ? "paused" : record.requirements?.phase === "early_review" || record.requirements?.phase === "final_review" ? record.requirements.phase : "implementing");
  const leaves = (record.plan ?? []).filter(p => !p.splitInto?.length);
  let control: ReturnType<Engine["controlView"]> | undefined;
  try { control = engine ? inspectionReader(engine, deadline).controlView() : undefined; }
  catch { statusErrors.push(errorFact("state_unavailable", "Current controls could not be read; no executable controls are returned.")); }
  const controls: { name: string; available: boolean; reason: string | null; required_inputs: string[]; invocation: string[] | null }[] = control && engine ? [...control.controls.filter(c => c.name !== "message-review"), ...engine.newPhaseControls()].map(c => ({ ...c, required_inputs: requiredInputs(c.name, c.name === "settings" && engine.buildRepositoriesOpen), invocation: ["kiln", c.name, work.canonical] })) : unavailableControls(reachable);
  const confirmed = engine?.confirmedSessionIds;
  const unconfirmedIds = engine ? new Set(engine.unconfirmedSessions.map(one => one.sessionId)) : undefined;
  const active = processConfirmed(engine?.current) ? engine!.current!.session?.sessionId : undefined;
  const occupied = engine?.current?.processRunning ? engine.current.session?.sessionId : undefined;
  const history = readHistory(work, confirmed?.size ? confirmed : active, deadline, unconfirmedIds?.size ? unconfirmedIds : undefined);
  try {
  // `kiln handoff` reads saved sessions itself, so it is listed with its own availability, with or without a controller (AC-BOT-01).
  controls.push(handoffControl(work, history, engine, occupied));
  const last = latestActivity({ ...work, record }, history, view, cache?.last_activity, deadline);
  const savedMessage = savedStop && savedStop[1].stop?.kind !== "not_resumable" && !savedStop[1].stop?.interrupted ? agentMessage(modelSession?.runs.at(-1)) : undefined;
  const audit = record.completionAudits?.activities.find(a => `audit-${a.activityId}` === phase);
  const preflight = phase !== null && activityKeyKind(phase) === "preflight";
  const stage = record.requirements?.stages.find(s => `req-${s.activityId}` === phase);
  const savedActivity = { phase_id: audit || preflight || phase === RUN_KEY ? null : phase, kind: audit?.kind ?? record.activities?.find(a => a.key === phase)?.kind ?? (phase === null ? null : activityKeyKind(phase) === "phase" ? "implementation" : activityKeyKind(phase)), title: stage ? stage.ran[0]?.title ?? stage.expected?.title ?? (stage.task === "review" ? "Stakeholder review" : "Next requirements stage") : audit ? recordedAuditName(record, audit).title : preflight ? "Preflight" : record.plan?.find(p => p.id === phase)?.title ?? (phase === "pr" ? "Final delivery" : phase === RUN_KEY ? "The run" : null), round: audit?.round ?? null, continuation_index: audit?.continuationIndex ?? null, activity_id: audit?.activityId ?? null };
  const completedKey = record.activities?.findLast(a => record.phases[a.key]?.doneAt)?.key;
  // A pending request carried through a Folder missing base-branch start names its phase (missing worktree recovery, "The Folder Check").
  const pauseKey = record.pause.activeSince ? completedKey : record.pause.requestedFor ?? view?.liveControl?.target.activityKey ?? phase;
  const pauseName = pauseKey ? recordedWorkName(record, pauseKey) : "activity";
  const pauseLabel = pauseName.charAt(0).toUpperCase() + pauseName.slice(1);
  const takeover = view?.liveControl?.takeover;
  const pauseNow = view?.liveControl?.pauseNow;
  // Under Pause now: "Pausing — …" with its running commands or processes, or "Paused."; with no projection, only say a new session is starting when one actually is (Kiln Pause Now, "The Pause Now State"; Kiln Run It Again AC-LIVE-01).
  const continues = reachable && engine.workingSessions > 0 ? " Current work continues." : "";
  const takeoverStatus = takeover ? takeover.kind === "delivery_recovery" ? "Delivery uncertain. Review the conversation before explicit hand-back." : pauseNow ? pauseNow.phase === "paused" ? "Paused." : reachable ? pausingStatusText(pauseNow) : PAUSE_UNFINISHED : takeoverFallbackStatus(takeover, engine) : record.pause.activeSince ? `${pauseLabel} finished. Paused before the next activity.` : record.pause.requestedAt ? `Will pause after ${pauseLabel} finishes.${continues}` : null;
  const pauseStatus = takeover && record.pause.requestedAt && !record.pause.activeSince ? `${takeoverStatus} Will pause after ${pauseLabel} finishes.${continues}` : takeoverStatus;
  const retainedInstructions = sessionId ? cache?.handoffs?.[sessionId] : undefined;
  if (savedStop && !stop && !retainedInstructions) statusErrors.push(errorFact("state_unavailable", "Saved inspection stop details are unavailable; readable stop facts are retained, but no matching recovery instructions were saved."));
  const savedHumanRequests = modelSession?.agentId === "codex" ? modelSession.runs.at(-1)?.codex?.humanRequests ?? null : modelSession ? [] : null;
  // With the controller stopped, the saved session's refusals; never a preflight's (Kiln Antigravity CLI AC-RUN-03).
  const savedRefusedActions = modelSession && modelSession.kind !== "preflight" ? refusedActionsOf(modelSession) : undefined;
  const stopDetail = stop ? { ...stop, ...publicIdentity(stop), ...(stop.limit ? { limit: publicLimit(stop.limit, !reachable) } : {}), reason: stop.kind, final_message: stop.finalMessage ?? null, message_complete: true, failed_checks: stop.checks.filter(c => !c.passed), session_id: stop.sessionId ?? null, human_requests: stop.humanRequests ?? [], checked_at: stop.checkedAt ?? null, ...(stop.ownStep ? { own_step: stop.ownStep } : {}) }
    : savedStop ? { reason: savedStop[1].stop!.kind, final_message: savedMessage?.trim() ? savedMessage : null, message_complete: !!modelSession, message_reason: !modelSession ? "Saved session is unavailable; its final message cannot be established." : savedMessage?.trim() ? null : "No final message was saved for this stop.", failed_checks: savedStop[1].stop!.checks.filter(c => !c.passed), checked_at: savedStop[1].stop!.checkedAt, human_requests: savedHumanRequests, ...(savedRefusedActions ? { refusedActions: savedRefusedActions } : {}), ...(savedStop[1].stop!.ownStep && !record.billing?.hold ? { own_step: savedStop[1].stop!.ownStep } : {}),
      session_id: sessionId ?? null, sessionId: sessionId ?? null, activity: savedActivity, agent: modelSession ? modelSession.agentId ?? "claude_code" : null,
      recovery: retainedInstructions ? { state: "stale", observed_at: cache!.observed_at, reason: "Controller disconnected; last-known recovery instructions.", ...retainedInstructions } : { state: "unavailable", observed_at: null, reason: "Saved recovery instructions are unavailable without a matching inspection sidecar.", resume_command: null, continuation_prompt: null, fresh_session_instructions: null } } : null;
  let progress: ProgressRow[] = [];
  try { progress = progressRows(record, engine?.current && engine.underWay(engine.current.phaseKey) ? engine.current.phaseKey : undefined, auditWaiverReader(engine ? dirname(dirname(engine.stateDirectory)) : work.root, engine?.stateDirectory ?? work.directory, deadline), engine?.unconfirmedSessions.map(one => one.key)); }
  catch { statusErrors.push(errorFact("state_unavailable", "Waiver facts could not be read completely.")); }
  const waived = (key: string | null | undefined) => {
    const row = key ? progress.find(r => r.key === key) : undefined;
    return row ? { waived_checks: row.waived_checks, waivers: row.waivers, warnings: row.warnings } : { waived_checks: 0, waivers: [], warnings: [] };
  };
  const keyOf = (a: { id?: string; activityId?: string; kind?: string; key?: string; phase_id?: string | null; activity_id?: string | null }) => a.key ?? (a.kind === "final_delivery" ? "pr" : a.kind === "delivery_audit" || a.kind === "test_audit" ? (a.activityId ?? a.activity_id) && `audit-${a.activityId ?? a.activity_id}` : a.id ?? a.phase_id);
  const stopRecord = savedStop?.[1].stop;
  let markComplete: Record<string, unknown> = { offered: false, reason: "Controller is disconnected; no executable controls." };
  if (engine) {
    // The repeated command acknowledges a reply kept unsent for this stop, as Mark complete requires (AC-WAIVE-05).
    const unsentReply = !!control && engine.commands.unsent(control.target).length > 0;
    try { markComplete = markCompletePreview(engine.markCompleteOffer(), work.canonical, control?.token ?? null, unsentReply); }
    catch { statusErrors.push(errorFact("state_unavailable", "Whether this can go on without a fix could not be read.")); markComplete = { offered: false, reason: "Whether this can go on without a fix could not be read." }; }
  }
  // A billing hold that names the stopped activity carries its own check run and rows, as the engine reads them (waivers "Check Runs").
  const hold = record.billing?.hold;
  const heldRun = hold?.checks && (hold.phaseKey === stop?.phaseId || hold.phaseKey === savedStop?.[0]) ? { run: hold.run, checks: hold.checks } : undefined;
  const stopWaivers = (detail: Record<string, unknown>) => {
    const checks = (detail.checks ?? heldRun?.checks ?? stopRecord?.checks ?? []) as CheckResult[];
    const run = heldRun ? heldRun.run : stopRecord?.run;
    return { ...detail, checks: checks.map(projectCheck), failed_checks: checks.filter(c => !c.passed).map(projectCheck),
      check_run: run ? { id: run.id, at: run.at, origin: run.origin, finished: run.finished, counts: checkCounts(checks) } : null,
      mark_complete: markComplete };
  };
  const activityFacts = (activity: Record<string, unknown> | null | undefined) => activity && { ...activity, ...(activity.unconfirmed ? { state: "unconfirmed" } : {}), ...(activity.timing && !reachable ? { timing: stoppedClock(activity.timing as Timing) } : {}), ...waived(keyOf(activity)) };
  // The activity status reports: the current one, else the next (Kiln Phase Model Tiers, "Command line").
  const underWayRow = view?.activities?.find(a => a.state === "implementing" || a.state === "needs_you" || a.state === "waiting") ?? view?.activities?.find(a => a.interrupted);
  const reportedRow = underWayRow ?? view?.activities?.find(a => a.state === "next" || a.state === "planned");
  const reportedChoice = reportedRow?.model?.choice;
  // A live run says what the home screen shows for it (Kiln Home Status and Navigation, "Interfaces").
  const line = engine && view ? runLine(engine, view) : undefined;
  // Each stop, pause, waiting review and waiting pull request says what a terminal can do about it (Kiln Follow Your Run UI AC-CLI-01).
  const savedAt = reachable ? undefined : cache?.observed_at ?? work.observedAt;
  const paused = stopDetail ? undefined : pausedAnswer(view, !!record.pause.activeSince);
  // The work whose command that is, in words, as the text names it.
  const heldWork = paused?.key === undefined ? {} : { terminal_work: activityKeyKind(paused.key) === "preflight" ? "the preflight" : recordedWorkName(record, paused.key) };
  const waitingPull = pullRequestAnswer(view);
  const answer = result({ ...(line ? { line } : {}), ...(view?.requirements ? { requirements: requirementsFacts(view.requirements, savedAt) } : {}), prd_path: work.canonical, execution_id: record.executionId!, prd: { name: record.featureName, path: work.canonical, directory: record.prdDirectory }, document_state: existsSync(work.canonical) ? "available" : "document_unavailable",
    repositories: record.repositories.length ? record.repositories.map(r => r.name) : [record.repository.name],
    repository_details: repositoryDetails(record), review_repositories: reviewFacts(record, work.canonical, engine, control),
    controller: reachable ? "reachable" : "stopped", working_sessions: engine?.workingSessions ?? 0, unconfirmed_sessions: unconfirmedFacts(engine), facts: { state: reachable ? "current" : "stale", observed_at: reachable ? new Date().toISOString() : savedAt!, reason: reachable ? null : "Controller disconnected; only last-known facts are available." },
    state, phases: { completed: view?.feature.phasesDone ?? leaves.filter(p => effectiveRecordedClosed(record, p)).length, total: view?.feature.phasesTotal ?? leaves.length },
    activity: activityFacts((underWayRow ?? savedActivity) as Record<string, unknown>),
    // The current activity's progress steps, a skipped one and one run though asked to skip included (Kiln Optional Implementation Steps AC-BOT-02).
    steps: stepFacts(view?.current?.steps ?? view?.needsYou?.steps) ?? null,
    // Which optional steps each implementation phase runs, on or off (AC-BOT-02).
    optional_steps: Object.fromEntries(Object.entries(stepsOn(record.settings)).map(([step, on]) => [step, on ? "on" : "off"])),
    // The reported activity's agent and model: its session's recorded choice, else its row's choice (Kiln Phase Model Tiers, "Command line").
    agent: view?.current?.agentId ?? stop?.agentId ?? modelSession?.agentId ?? reportedChoice?.agentId ?? null, model: view?.current?.requested ?? view?.current?.model ?? stop?.requested ?? (reportedChoice ? { model: reportedChoice.model, ...(reportedChoice.effort ? { effort: reportedChoice.effort } : {}) } : null),
    ...sessionModels(modelSession, reportedChoice),
    started_at: record.startedAt ?? null, last_activity: lastActivityFacts(last, reachable),
    live_control: liveControlFacts(view?.liveControl, reachable),
    compatibility: statusCompatibility(record),
    pause_status: pauseStatus,
    // The instruction Kiln can't tell the result of, which holds back every other (Kiln Run It Again AC-HOLD-03), and why the run couldn't be read again after one was released.
    held_instruction: heldFacts(view?.heldInstruction),
    // Why Kiln takes no instruction until it is started again: a write of its journal, or of the record for an instruction, failed, and nothing is under way.
    storage_fault: view?.storageFault && reachable ? { reason: view.storageFault.reason } : null,
    check_failed: checkFailed ? { reason: checkFailed.error!, released_receipt_id: checkFailed.releasedReceiptId } : null,
    // The snapshot's loop limits, counts and position (AC-STOP-05); read from the record when no snapshot was saved.
    audit_loops: view?.auditLoops ?? savedAuditLoops(record),
    // The items for a person at a Needs you stop on an audit, or at the hold stop (AC-ITEM-02).
    items: view?.items?.map(projectPersonItem) ?? null,
    // A finished run's loops, For you and pull requests, and the offer to continue the finished page shows (AC-LEFT-02, AC-BOT-02).
    delivered: view?.delivered ? deliveredFacts(view.delivered, record) : null,
    continuation: record.completedAt && (view?.continuation?.check ?? record.completedPlanCheck) ? continuationFacts((view?.continuation?.check ?? record.completedPlanCheck)!, record.prdDirectory) : null,
    // What GitHub last showed of the delivery's pull requests, and whether it waits to merge (Kiln After Delivery AC-BOT-02).
    after_delivery: withTerminal(afterDeliveryFacts(record, view?.afterDelivery), waitingPull, savedAt),
    pause: withTerminal({ ...record.pause, ...heldWork }, paused, savedAt), usage_wait: view?.waiting ? { ...view.waiting, ...publicIdentity(view.waiting), limit: publicLimit(view.waiting.limit, !reachable) } : wait?.[1].wait ?? null, stop: stopDetail && { ...stopWaivers(stopDetail as Record<string, unknown>), ...terminalFields(stopAnswer(view, stop ? stop.phaseId : savedStop?.[0]), savedAt), locate: locateFacts(record, work.canonical, control) },
    // Each activity's tier and model, as the snapshot gives them (Kiln Phase Model Tiers, "Command line").
    progress: progress.map(row => { const shown = view?.activities?.find(a => a.id === row.key || a.id === engine?.judgedId(row.key)); return { ...row, tier: shown?.tier ?? null, model: shown?.model ?? null, skips: skipsFacts(shown?.skips) }; }),
    // Every row of the plan, those Kiln hasn't allocated yet and the planned ones included, with its tier and model, so a bot reads which it may change with kiln model (AC-PICK-05).
    plan_models: view?.activities ? view.activities.map(a => ({ id: a.id, title: a.title, kind: a.kind ?? "phase", planned: a.plannedActivity === true, tier: a.tier ?? null, model: a.model ?? null, ...launchDecisionFacts(a), skips: skipsFacts(a.skips), ...(a.skippedByLimit ? { skipped_by_limit: true } : {}), ...(a.byHand ? { by_hand: a.byHand } : {}) })) : null,
    // One card for each account the run can be billed on, as the snapshot has them (Kiln Home Status and Navigation, "Billing Cards"); null from a snapshot saved before the cards.
    billing_cards: view?.billingCards ?? null,
    completion: { completed_at: record.completedAt ?? null, pull_requests: record.pullRequests ?? [], merged_branches: record.mergedBranches ?? [] },
    // Phases side by side (Kiln Parallel Phases AC-CLI-01): the choice, the header's state, each phase in progress with its own controls and token, what each unstarted phase waits for, and the whole run's stops.
    ...parallelFacts(record, view, engine, work.canonical, { work: { ...work, record }, history, deadline, errors: statusErrors, waived, active: occupied, savedAt }),
    status_token: control?.token ?? null, controls, unsent_replies: engine && control ? engine.commands.unsent(control.target).map(r => ({ command_id: r.command_id, text: r.reply_text, delivery: r.effects.reply })) : [],
    ...(full ? { plan: record.plan ?? [], activity_history: ((view?.activities ?? record.activities ?? []) as unknown as Record<string, unknown>[]).map(activityFacts), settings: settingsFacts(record), account: accountFacts(work, view, reachable && !!view, history), session_history: { complete: history!.complete, errors: history!.errors, phases: history!.phases } } : {}),
  }, [...statusErrors, ...last.errors]);
  if (engine && JSON.stringify(engine.record) !== before) throw new ControlFailure("state_unavailable", "Execution changed while status was assembled; refresh status.");
  if (full) return ownResult(answer, history.dispose, deadline);
  history.dispose(); return answer;
  } catch (error) { history.dispose(); throw error; }
}
/**
 * What status adds for phases run side by side (Kiln Parallel Phases, "Command line"): always the
 * choice and its maximum; with a snapshot, the run's state as the page's header gives it, every
 * phase that holds a place as one phase's report with its own controls and `status_token`, what
 * each phase that hasn't started waits for, and the whole run's stops.
 *
 *   parallelFacts(record, view, engine, path).phases_run  // { choice: "in_parallel", at_most: 2 }
 */
export function parallelFacts(record: SavedWork["record"], view: Snapshot | undefined, engine: Engine | undefined, canonical: string, saved?: { work: SavedWork; history: History; deadline: number; errors: ControlError[]; waived: (key: string) => Record<string, unknown>; active: string | undefined; savedAt: string | undefined }): Record<string, unknown> {
  const choice = phasesRunOf(record.settings.phasesRun);
  const phases_run = choice.choice === "in_parallel" ? { choice: "in_parallel", at_most: choice.atMost } : { choice: "one_at_a_time", at_most: null };
  const line = view ? headerLine(view) : undefined;
  const header = line ? { state: view!.parallelHeader?.state?.kind ?? null, phases: view!.parallelHeader?.state?.phases ?? [], label: line.label, subject: line.subject ?? null, stopped_at: line.stoppedAt ?? null, additions: line.additions } : null;
  const billingStop = view?.runStops?.find(stop => stop.kind === "billing");
  const phases_in_progress = (view?.inProgress ?? []).map(entry => {
    let controls: { name: string; available: boolean; reason: string | null; required_inputs: string[]; invocation: string[] | null }[] = unavailableControls(false);
    let token = entry.controlToken;
    let own: ReturnType<Engine["controlView"]> | undefined;
    if (engine) {
      own = engine.controlView(entry.key);
      token = own.token;
      // Only a command whose contract takes --phase is given one; a run-level control's invocation is today's (AC-CLI-01).
      controls = own.controls.filter(c => c.name !== "message-review").map(c => ({ ...c, reason: c.reason ?? null, required_inputs: requiredInputs(c.name), invocation: ["kiln", c.name, canonical, ...(takesPhase(c.name) ? ["--phase", entry.phaseId] : [])] }));
    }
    const stop = entry.needsYou;
    const session = entry.current ?? stop ?? entry.waiting;
    // Its latest session, read as today's report reads the one phase's: an interrupted phase has no live session in its view, so its facts come from here and its row's choice (AC-CLI-01).
    const sessionId = session?.sessionId ?? record.phases[entry.key]?.sessionIds.at(-1);
    let latest: SessionRecord | undefined;
    if (sessionId) {
      try { latest = saved ? readInspectionSession(saved.work, entry.key, sessionId, saved.deadline) : engine?.latestSession(entry.key); }
      catch { saved?.errors.push(errorFact("state_unavailable", `Phase ${entry.phaseId}'s session model observation is unavailable.`)); }
    }
    const row = view!.activities?.find(one => one.id === entry.phaseId);
    const choice = row?.model?.choice;
    const requested = entry.current?.requested ?? stop?.requested ?? entry.waiting?.requested;
    const model = requested?.model ?? entry.current?.model ?? stop?.model ?? entry.waiting?.model ?? choice?.model ?? null;
    const effort = requested?.effort ?? entry.current?.effort ?? stop?.effort ?? entry.waiting?.effort ?? choice?.effort ?? null;
    // An audit or the pull request a preflight runs ahead of is listed here too.
    const kind = activityKeyKind(entry.key);
    const title = view!.phases.find(row => row.id === entry.phaseId)?.title ?? (kind === "phase" ? null : recordedWorkName(record, entry.key));
    // Each phase's report is today's for one phase (AC-CLI-01): its activity, live control, pause status, unsent replies, stop with its checks, recovery, Mark complete and locate facts.
    const last = saved ? latestActivity(saved.work, saved.history, { current: entry.current } as Snapshot, undefined, saved.deadline, entry.key) : { activity: lastSeen(entry), errors: [] };
    saved?.errors.push(...last.errors.filter(error => !saved.errors.some(known => known.message === error.message)));
    if (saved) controls = [...controls, handoffControl(saved.work, saved.history, engine, saved.active, { id: entry.phaseId, sessionId })];
    // A disconnected report's limits are the cached ones, marked as such, as today's are.
    const waiting = entry.waiting && !engine ? { ...entry.waiting, limit: retainedLimit(entry.waiting.limit) } : entry.waiting;
    const stopLimit = stop?.limit && !engine ? retainedLimit(stop.limit) : stop?.limit;
    const pauseNow = entry.liveControl?.pauseNow;
    const takeover = entry.liveControl?.takeover;
    const pause_status = takeover ? takeover.kind === "delivery_recovery" ? "Delivery uncertain. Review the conversation before explicit hand-back." : pauseNow ? pauseNow.phase === "paused" ? "Paused." : engine ? pausingStatusText(pauseNow) : PAUSE_UNFINISHED : takeoverFallbackStatus(takeover, engine, entry.key) : null;
    const unsent_replies = engine && own ? engine.commands.unsent(own.target).map(r => ({ command_id: r.command_id, text: r.reply_text, delivery: r.effects.reply })) : (entry.unsentReplies ?? []).map(r => ({ command_id: null, text: r.text, delivery: null }));
    const markComplete = engine && own ? engine.forPhase(entry.key, () => markCompletePreview(engine.markCompleteOffer(), canonical, own.token, engine.commands.unsent(own.target).length > 0, entry.phaseId)) : { offered: false, reason: "Controller is disconnected; no executable controls." };
    const run = stop?.checkRun;
    const stopFacts = stop ? { ...stop, ...publicIdentity(stop), ...(stopLimit ? { limit: publicLimit(stopLimit, !engine) } : {}), reason: stop.kind, stopped_at: stop.stoppedAt, final_message: stop.finalMessage ?? null, message_complete: true,
      session_id: stop.sessionId ?? null, human_requests: stop.humanRequests ?? [], checked_at: stop.checkedAt ?? null, ...(stop.ownStep ? { own_step: stop.ownStep } : {}),
      resume_command: stop.resumeCommand ?? null, fresh_session_instructions: stop.freshSessionPrompt, fresh_session_command: stop.freshSessionCommand, recovery: stop.phaseRecovery ?? null,
      checks: stop.checks.map(projectCheck), failed_checks: stop.checks.filter(c => !c.passed).map(projectCheck),
      check_run: run ? { id: run.id, at: run.at, origin: run.origin, finished: run.finished, counts: checkCounts(stop.checks) } : null,
      mark_complete: markComplete, locate: locateFacts(record, canonical, own, { key: entry.key, id: entry.phaseId }) } : null;
    return {
      phase_id: entry.phaseId, key: entry.key, state: entry.headerState === "unconfirmed" ? "unconfirmed" : entry.state, header_state: entry.headerState, ...(entry.current?.unconfirmed ? { unconfirmed: entry.current.unconfirmed } : {}), title,
      activity: { phase_id: entry.phaseId, kind: kind === "phase" ? "implementation" : record.completionAudits?.activities.find(one => `audit-${one.activityId}` === entry.key)?.kind ?? kind, title, agent: session?.agentId ?? latest?.agentId ?? choice?.agentId ?? null, model, effort, session_id: sessionId ?? null,
        started_at: entry.current?.startedAt ?? stop?.sessionStartedAt ?? entry.waiting?.sessionStartedAt ?? latest?.runs[0]?.startedAt ?? null, last_activity: lastActivityFacts(last, !!engine),
        tier: row?.tier ?? null, ...(saved?.waived(entry.key) ?? {}) },
      ...sessionModels(latest, choice),
      steps: stepFacts(entry.current?.steps ?? stop?.steps ?? entry.waiting?.steps ?? entry.steps) ?? null,
      live_control: liveControlFacts(entry.liveControl, !!engine),
      pause_status, unsent_replies,
      stop: stopFacts,
      // What a terminal can do about this phase, stopped or paused, or when it will be able to.
      ...terminalFields(cardAnswer(view, entry.key), engine ? undefined : saved?.savedAt ?? ""),
      usage_wait: waiting ? { ...waiting, ...publicIdentity(waiting), limit: publicLimit(waiting.limit, !engine), session_id: waiting.sessionId, resume_held_by: entry.resumeHeldBy?.reason ?? null } : null,
      // Its launch waits on the run's billing approval, and the phase that approval is pending on, as its card says (AC-CLI-01, AC-STOP-01).
      // A waiting phase whose resume the approval holds says so in its usage wait instead, as its card does.
      launch_held_by: entry.launchHeldByBilling && entry.resumeHeldBy?.reason !== "billing" ? { reason: "billing", pending_on: billingStop?.phaseId ?? null, ...(billingStop?.accountCheckFailed ? { account_unread: true } : {}) } : null,
      bringing_in: entry.bringingIn ?? [],
      workspace: entry.workspace,
      status_token: token, controls,
    };
  });
  const phases_waiting = (view?.phases ?? []).filter(row => row.waits).map(row => ({ phase_id: row.id, title: row.title, next: row.state === "next", waits: row.waits, line: planWaitLine(row.waits!), runs_alone: row.runsAlone ? runsAloneWhy(row.runsAlone) : null }));
  // A stop recorded with nothing in progress is reported as `needs_you`, as it always was; the page alone lists it here.
  const run_stops = (view?.inProgress ? view.runStops ?? [] : []).map(stop => ({ reason: stop.kind, title: stop.title, phase_id: stop.phaseId ?? null, agent: stop.billingAgentId ?? null, stopped_at: stop.stoppedAt, checks: (stop.checks ?? []).map(projectCheck), failed_checks: (stop.checks ?? []).filter(c => !c.passed).map(projectCheck), checked_at: stop.checkedAt ?? null, ...terminalFields(stop.terminal, engine ? undefined : saved?.savedAt ?? "") }));
  // A preflight beside the phases is none of them, and it can stand stopped, interrupted or waiting while they do: it says what a terminal can do about it itself (Kiln Follow Your Run UI AC-CLI-01).
  const beside = view?.preflightBeside;
  const preflight_in_progress = beside ? { key: beside.key, header_state: beside.headerState, ...terminalFields(cardAnswer(view, beside.key), engine ? undefined : saved?.savedAt ?? "") } : null;
  return { phases_run, header, phases_in_progress, preflight_in_progress, phases_waiting, run_stops };
}
/** The status object of a pause or a waiting delivery, with what a terminal can do about it while there is something to say. */
function withTerminal<T extends object | null>(facts: T, waits: { answer: Parameters<typeof terminalFields>[0] } | undefined, savedAt: string | undefined): T {
  return facts && waits ? { ...facts, ...terminalFields(waits.answer, savedAt) } : facts;
}
/** The requirements side, whose review says what a terminal can do in the fields every stop has. */
function requirementsFacts(requirements: NonNullable<Snapshot["requirements"]>, savedAt: string | undefined): Record<string, unknown> {
  if (!requirements.review) return { ...requirements };
  const { terminal, ...review } = requirements.review;
  return { ...requirements, review: { ...review, ...terminalFields(terminal, savedAt) } };
}
/** Whether a command's contract takes --phase, so a phase's control names it only where it is accepted. */
function takesPhase(name: string): boolean {
  return commandContracts.some(contract => contract.path.length === 1 && contract.path[0] === name && contract.flags.phase !== undefined);
}
/** The controls a report lists when none can be read: each planned one, unavailable, with why. */
function unavailableControls(reachable: boolean): { name: string; available: boolean; reason: string | null; required_inputs: string[]; invocation: string[] | null }[] {
  return PLANNED_CONTROLS.filter(name => name !== "handoff").map(name => ({ name, available: false, reason: reachable ? "Current controls could not be read." : "Controller is disconnected; no executable controls.", required_inputs: requiredInputs(name), invocation: null }));
}
/** The model a session asked for and the one it reported running, else what its row's choice asks for (Kiln Phase Model Tiers, "Command line"). */
function sessionModels(session: SessionRecord | undefined, choice: { model: string; effort?: Effort | null } | undefined): { requested_model: unknown; effective_model: unknown } {
  const run = session?.runs.at(-1);
  return {
    requested_model: session ? { model: session.cursor?.launchSpec ?? session.model, effort: session.effort ?? null } : choice ? { model: choice.model, effort: choice.effort ?? null } : null,
    effective_model: run?.cursor?.confirmedModel ? { model: run.cursor.confirmedModel } : run?.codex?.effective ?? (session?.initModel ? { model: session.initModel } : null),
  };
}
/** Each session Kiln can't tell the state of, and why (Kiln Run It Again AC-LIVE-01); none with no controller, which checks nothing. */
function unconfirmedFacts(engine: Engine | undefined): { activity_key: string; phase_id: string | null; session_id: string; since: string; reason: string }[] {
  return (engine?.unconfirmedSessions ?? []).map(({ key, sessionId, unconfirmed: { since, reason } }) => ({ activity_key: key, phase_id: activityKeyKind(key) === "phase" ? engine!.judgedId(key) : null, session_id: sessionId, since, reason }));
}
/** A saved clock with no Kiln running to carry it on: it stands where it was saved (Kiln Run It Again AC-LIVE-02). */
function stoppedClock({ advancing: _advancing, ...timing }: Timing): Timing { void _advancing; return timing; }
/** The latest activity with whether it is current, stale (controller disconnected) or unavailable (not read completely). */
function lastActivityFacts(last: { activity: ActivityObservation; errors: unknown[] }, reachable: boolean): Record<string, unknown> {
  return { ...last.activity, state: last.errors.length ? "unavailable" : reachable ? "current" : "stale", ...(last.errors.length ? { reason: "Latest activity could not be read completely; dated known facts are retained." } : {}) };
}
/** Live control with its receipts; with the controller disconnected, it and its input are unavailable, saying why. */
function liveControlFacts(live: Snapshot["liveControl"], reachable: boolean): Record<string, unknown> | null {
  return live ? { ...live, messages: live.messages?.map(m => ({ ...m, receipt: messageReceiptLabel(m.delivery, live.agent) })), state: reachable ? "current" : "stale", ...(reachable ? {} : { available: false, reason: "Controller disconnected; reconnect before acting.", input: { ...live.input, available: false, reason: "Controller disconnected; reconnect before sending." } }) } : null;
}
/** A phase in progress's latest observed activity from its view alone, when no saved history is read: what its session last showed, or when it stopped or began to wait. */
function lastSeen(entry: NonNullable<Snapshot["inProgress"]>[number]): ActivityObservation {
  const seen = [entry.current?.seenInSession && { observed_at: entry.current.seenInSession.at, description: entry.current.seenInSession.text }, entry.current?.latestLine && { observed_at: entry.current.latestLine.at, description: entry.current.latestLine.text },
    entry.needsYou && { observed_at: entry.needsYou.stoppedAt, description: "Activity needs you." }, entry.waiting && { observed_at: entry.waiting.since, description: "Waiting for usage." }]
    .filter((one): one is { observed_at: string; description: string } => !!one && Number.isFinite(Date.parse(one.observed_at)));
  return seen.sort((a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at))[0] ?? { observed_at: null, description: null };
}
/** The audit loop limits and counts from the saved record, for a run with no saved snapshot; no position without one. */
function savedAuditLoops(record: SavedWork["record"]): AuditLoopsView {
  const limits = limitsInForce(record);
  const kind = (one: "delivery" | "test") => ({ used: loopsUsed(record.auditLoops, one), limit: limitOf(limits, one), closed: kindClosed(record, one), floor: limitFloor(record, one), skipped: limitOf(limits, one) === 0, ...(ranByHand(record, one) ? { byHand: true as const } : {}) });
  return { settings: loopSettings(record.settings), delivery: kind("delivery"), test: kind("test"), ...(record.auditLoops?.atPullRequest ? { frozen: { at: record.auditLoops.atPullRequest.at } } : {}) };
}
/** `--detail full`'s settings: the runtime preferences and the two audit loop limits. */
function settingsFacts(record: SavedWork["record"]): Record<string, unknown> {
  const loops = loopSettings(record.settings);
  return { keep_awake: record.settings.keepAwake, resume_after_usage_limit: record.settings.resumeAfterUsageLimit, delivery_audit_loops: loops.deliveryLimit, test_audit_loops: loops.testLimit, ...stepsOn(record.settings), ...(record.requirements ? { wait_at_early_review: record.settings.waitAtEarlyReview !== false } : {}) };
}
/** `kiln status` while a folder is missing (AC-GONE-02): the state, no current activity, no stop, no phase progress. */
function folderMissingStatus(work: SavedWork, engine: Engine | undefined, folders: FolderCheck, full: boolean, deadline: number): Result {
  const record = engine?.record ?? work.record;
  const reachable = !!engine;
  const control = engine ? engine.controlView() : undefined;
  const checkFailed = record.restartReviewBarrier?.state === "check_failed" ? record.restartReviewBarrier : undefined;
  // Reset, and Stop waiting while an instruction is held, are the controls left while a folder is missing (run restart "Availability"; Kiln Run It Again AC-HOLD-03), so a running Kiln returns its status token.
  const controls = PLANNED_CONTROLS.map(name => {
    const offered = name === "reset" || name === "stop-waiting" && engine?.heldInstruction ? control?.controls.find(one => one.name === name) : undefined;
    return offered ? { name, available: offered.available, reason: offered.reason, required_inputs: ["PRD-path", "--only-if-status-matches", "--command-id"], invocation: ["kiln", name, work.canonical] }
      : { name, available: false, reason: "This run’s folder is missing; set the run up again with kiln run.", required_inputs: requiredInputs(name), invocation: null };
  });
  // The setup panel shows the Accounts card while a folder is missing, so `kiln account` reports it too (Kiln Accounts and Usage AC-CLI-01).
  const errors = [];
  let held = engine?.heldInstruction;
  if (!engine) {
    try { held = cached(work, deadline)?.snapshot.heldInstruction; }
    catch { errors.push(errorFact("state_unavailable", "The saved view of the run could not be read, so a held instruction may be missing here.")); }
  }
  let account: Record<string, unknown> | undefined;
  if (full) {
    let view: Snapshot | undefined;
    try { view = engine ? inspectionSnapshot(engine, deadline) : undefined; }
    catch { errors.push(errorFact("state_unavailable", "The current browser projection could not be assembled; account facts come from saved records.")); }
    const history = readHistory(work, undefined, deadline);
    try { account = accountFacts(work, view, reachable && !!view, history); } finally { history.dispose(); }
  }
  return result({ prd_path: work.canonical, execution_id: record.executionId!, prd: { name: record.featureName, path: work.canonical, directory: record.prdDirectory }, document_state: existsSync(work.canonical) ? "available" : "document_unavailable",
    repositories: record.repositories.length ? record.repositories.map(r => r.name) : [record.repository.name],
    repository_details: repositoryDetails(record), review_repositories: null,
    controller: reachable ? "reachable" : "stopped", working_sessions: engine?.workingSessions ?? 0, unconfirmed_sessions: unconfirmedFacts(engine), facts: { state: "current", observed_at: folders.checkedAt, reason: null },
    state: "folder_missing", folder_missing: folderFacts(folders, work.canonical, record), phases: null, activity: null, stop: null, usage_wait: null, live_control: null, pause: record.pause, pause_status: null,
    // An instruction Kiln can't tell the result of is named here as it is with the folder in place, and may be released.
    held_instruction: heldFacts(held), storage_fault: engine?.storageFault ? { reason: engine.storageFault.reason } : null,
    check_failed: checkFailed ? { reason: checkFailed.error!, released_receipt_id: checkFailed.releasedReceiptId } : null,
    progress: [], started_at: record.startedAt ?? null, completion: { completed_at: null, pull_requests: [], merged_branches: [] },
    status_token: control?.token ?? null, controls, unsent_replies: [],
    ...(full ? { plan: record.plan ?? [], settings: settingsFacts(record), account } : {}),
  }, errors);
}
/** The audit store's waiver results, read through the same private, bounded reads as inspection. */
function auditWaiverReader(root: string, stateDirectory: string, deadline: number): AuditWaiverReader {
  const store = new AuditStore(stateDirectory);
  return id => {
    const bytes = privateBytes(root, store.path(id), deadline);
    if (hashBytes(bytes) !== id) return undefined;
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as AuditWaiverResult;
    return value.kind === "audit_waiver" ? value : undefined;
  };
}
/**
 * `kiln handoff` among the status controls (AC-BOT-01): available when the session it would open
 * isn't running under Kiln or held by a takeover and its working directory is there. The provider
 * history read stays with `kiln handoff`, which reports it when it runs.
 */
function handoffControl(work: SavedWork, history: History, engine: Engine | undefined, activeId: string | undefined, phase?: { id: string; sessionId: string | undefined }) {
  // `phase`: one of several phases in progress, its own latest conversation, which `kiln handoff --phase` names (Kiln Parallel Phases AC-CLI-01).
  const control = (available: boolean, reason: string | null) => ({ name: "handoff", available, reason, required_inputs: requiredInputs("handoff"), invocation: ["kiln", "handoff", work.canonical, ...(phase ? ["--phase", phase.id] : [])] });
  if (phase && !phase.sessionId) return control(false, "No saved session.");
  let selected: Conversation | null;
  try { selected = chooseSession(work, history, phase?.sessionId, activeId); } catch { return control(false, "Saved sessions could not be read."); }
  if (!selected) return control(false, "No saved session.");
  if (activeId === selected.id || engine?.ownsInspectionSession(selected.id)) return control(false, engine?.unconfirmedSessions.some(one => one.sessionId === selected.id) ? "Kiln can't confirm whether this session is still running; a concurrent manual resume is unavailable." : "This conversation is currently running under Kiln; a concurrent manual resume is unavailable.");
  if (!workingDirectoryAvailable(selected.record.workingDirectory ?? work.record.settings.worktreePath)) return control(false, "The recorded working directory is unavailable.");
  const provider = providerConversationId(selected.record);
  if (typeof provider !== "string" || !safeSelector(provider)) return control(false, "Provider conversation identity is unknown.");
  const hold = heldConversation(engine?.record ?? work.record, selected.record.sessionId);
  const liveRun = selected.record.runs.at(-1);
  const inDoubt = processInDoubtOf(selected.record);
  if (inDoubt) return control(false, inDoubt);
  if ((hold?.target.sessionId === selected.record.sessionId || !!liveRun?.live && !liveRun.endedAt) && (!engine || hold?.state !== "released")) return control(false, !engine ? "Controller disconnected; reconnect to establish safe terminal release." : hold?.reason ?? "This conversation is still running.");
  return control(true, null);
}
/** What a Pause now hold with no pausing projection says: only claim a new session is starting while one is confirmed or launching (Kiln Run It Again AC-LIVE-01). */
function takeoverFallbackStatus(takeover: TakeoverHold, engine: Engine | undefined, key = takeover.target.activityKey): string {
  if (engine) {
    if (engine.unconfirmed(key)) return "Checking whether the session is still running.";
    if (engine.isStarting(key) || engine.forPhase(key, () => processConfirmed(engine.current))) return "The new session is starting.";
  }
  return takeover.releasedAt !== undefined || takeover.state === "released" ? "Paused." : PAUSE_UNFINISHED;
}

/** Why a saved conversation can't be opened by hand yet: a restarted Kiln couldn't tell whether its process still runs, and left it alone. */
function processInDoubtOf(session: SessionRecord): string | undefined {
  const run = session.runs.at(-1);
  return run?.endedAt === undefined ? run?.cleanupUnresolved : undefined;
}
/** A disconnected handoff reads the cached inspection alongside the current private ledger,
 * so a historical withdrawal takes effect even if the inspection sidecar predates it.
 * `resuming`: the saved conversation being resumed, judged as Kiln's own Resume judges it, so an
 * optional account reading that failed doesn't withhold it (AC-SPEND-04). With Kiln not running,
 * the resume command its cached stop offered stands where the cached inspection alone would refuse
 * it, apart from an API credential in the terminal's environment; that path reads no ledger, since
 * metered acceptances can no longer be withdrawn. */
function terminalSpending(work: SavedWork, view: Snapshot | undefined, agent: AgentId, model: string, env: NodeJS.ProcessEnv, engine?: Engine, resuming?: SessionRecord): boolean {
  if (judged(work, view, agent, model, env, engine, resuming)) return true;
  // Offline, a resume the cached stop offered for this conversation stands unless the terminal carries an API
  // credential; a Codex conversation also needs its own saved home, which the command pins.
  // The requirements review's hand-back command is judged by billing the same way, so it stands offline too (Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-04).
  const offered = view?.needsYou?.sessionId === resuming?.sessionId && !!view?.needsYou?.resumeCommand
    || view?.requirements?.review?.resumeSessionId === resuming?.sessionId && !!view?.requirements?.review?.resumeCommand;
  return !engine && !!resuming && offered && !overridden(agent, env) && (agent !== "codex" || !!resuming.conversation?.codexHome);
}
function judged(work: SavedWork, view: Snapshot | undefined, agent: AgentId, model: string, env: NodeJS.ProcessEnv, engine?: Engine, resuming?: SessionRecord): boolean {
  const panel = view?.agents?.find(a => a.agentId === agent);
  const exact = panel?.spendingRoutes?.find(r => r.model === model);
  const ordinary = agent === "codex" || agent === "claude_code" && !model.includes("[1m]");
  const ordinaryBilling = panel?.spendingRoutes?.length ? panel.spendingRoutes.find(r => !r.model.includes("[1m]"))?.billing : panel?.billing;
  const target = engine && resuming ? engine.resumeBillingTarget(resuming) : undefined;
  const continuation = !!target?.subscriptionContinuation;
  const billing = engine ? engine.billing.forTarget(target ?? engine.billingTarget(agent, model)) : exact?.billing ?? (ordinary ? ordinaryBilling : undefined);
  const review = billing?.next?.spending;
  if (!billing || billing.executionId !== work.record.executionId || !review?.permitted || !billing.canLaunch) return false;
  if (billing.next?.route === "subscription" && !engine && overridden(agent, env)) return false;
  if (agent === "codex") return reviewedCodexHome(engine?.record.billing ?? work.record.billing, billing.next, env, continuation);
  const ledger = (engine?.record.billing ?? work.record.billing)?.spending;
  return review.charges.length > 0 && review.charges.every(c => {
    if (c.required === "subscription") return true;
    if (!c.routeId || c.required !== "paid" && ledger?.paidRoutes.includes(c.routeId)) return false;
    return c.required === "included" || ledger?.decisions.some(d =>
      d.id === (c.required === "paid" ? c.paidId : c.warningId) && d.termsId === c.termsId && !d.withdrawnAt);
  });
}
/** The agent's own ID for a session's conversation: Cursor CLI's chat, Codex's thread, Antigravity CLI's conversation, else Claude Code's session ID. */
export function providerConversationId(session: SessionRecord): string | undefined {
  return session.agentId === "cursor" ? session.cursor?.chatId : session.agentId === "codex" ? session.conversation?.threadId : session.agentId === "antigravity" ? session.antigravity?.conversationId : session.sessionId;
}
/** A separately billed credential in the terminal's environment that would take the subscription's place. */
function overridden(agent: AgentId, env: NodeJS.ProcessEnv): boolean {
  if (agent === "cursor") return cursorApiConnection(env);
  if (agent === "claude_code") return environmentRoutesClaudeElsewhere(env);
  return false;
}
export async function handoffProjection(work: SavedWork, selector: string | undefined, env: NodeJS.ProcessEnv, engine?: Engine): Promise<Result> {
  const folders = failingFolders(engine?.record ?? work.record, engine, Date.now() + 5000);
  if (folders) {
    // No resume command, continuation prompt or fresh-session instructions from a folder that is gone (AC-GONE-01).
    return result({ prd_path: work.canonical, execution_id: work.record.executionId!, data: {
      session_id: null, provider_session_id: null, agent: reportedAgentId(engine), phase_key: null, working_directory: null,
      resumable: false, reason: "This run’s folder is missing. Set the run up again with kiln run.", active_under_kiln: false, state: "folder_missing", folder_missing: folderFacts(folders, work.canonical, engine?.record ?? work.record),
      provider_history: { state: "unavailable", observed_at: null, reason: "This run’s folder is missing." },
      resume_command: null, resume_argv: null, environment: {}, continuation_prompt: null, fresh_session_instructions: null,
    } });
  }
  if (engine?.record.liveControl) await engine.reconcileTakeover();
  const confirmed = engine?.confirmedSessionIds;
  const unconfirmedIds = engine ? new Set(engine.unconfirmedSessions.map(one => one.sessionId)) : undefined;
  const activeId = processConfirmed(engine?.current) ? engine!.current!.session?.sessionId : undefined;
  const occupiedId = engine?.current?.processRunning ? engine.current.session?.sessionId : undefined;
  const history = readHistory(work, confirmed?.size ? confirmed : activeId, undefined, unconfirmedIds?.size ? unconfirmedIds : undefined);
  try {
  const selected = chooseSession(work, history, selector, occupiedId);
  if (!selected) {
    const view = engine ? inspectionSnapshot(engine) : cached(work)?.snapshot;
    const stop = view?.needsYou;
    const cwd = stop && view ? engine?.sessionFolder ?? expandHome(view.feature.multiRepository ? view.settings.workspaceFolder : view.settings.worktreePath) : null;
    // With Kiln not running, a stop on an activity that hasn't started takes its current choice resolved now,
    // so a Model defaults, tier or change made after Kiln stopped names the agent its fresh session runs on (AC-PICK-07).
    const offline = !engine && stop && view && notStartedRow(work, view, stop.phaseId) ? offlineChoice(work, view, stop.phaseId, env).agentId : undefined;
    const choice = stop && view ? engine?.standingChoice(stop.phaseId) ?? offlineChoice(work, view, stop.phaseId, env) : undefined;
    const mayOpen = choice && terminalSpending(work, view, choice.agentId, choice.launchSpec ?? choice.model ?? "", env, engine);
    return result({ prd_path: work.canonical, execution_id: work.record.executionId!, data: {
      // With no session, the facts follow the activity's current choice (Kiln Phase Model Tiers AC-AGENTS-04).
      session_id: null, provider_session_id: null, agent: (stop && engine ? engine.agentOf(stop.phaseId) : offline) ?? view?.agents?.find(entry => entry.inUse)?.agentId ?? null,
      phase_key: stop?.phaseId ?? null, working_directory: cwd, resumable: false, reason: stop && !mayOpen ? "No saved session. Open Kiln and check the account's billing card before starting a terminal session." : "No saved session.", active_under_kiln: false,
      provider_history: { state: "unavailable", observed_at: null, reason: "No saved session." },
      resume_command: null, resume_argv: null, environment: {}, continuation_prompt: null,
      fresh_session_instructions: mayOpen && stop?.freshSessionCommand ? { command: offline && cwd ? newSessionCommand(offline, cwd, choice?.launchSpec ?? "") : stop.freshSessionCommand, prompt: stop.freshSessionPrompt } : null,
    } }, history.errors);
  }
  const session = selected.record; const cwd = session.workingDirectory ?? work.record.settings.worktreePath;
  const rawProvider = providerConversationId(session);
  const provider = typeof rawProvider === "string" && safeSelector(rawProvider) ? rawProvider : null;
  let available = false; let reason = "Provider conversation identity is unknown.";
  const sessionUnconfirmed = !!engine?.unconfirmedSessions.some(one => one.sessionId === selected.id);
  if (occupiedId === selected.id || engine?.ownsInspectionSession(selected.id)) reason = sessionUnconfirmed ? "Kiln can't confirm whether this session is still running; a concurrent manual resume is unavailable." : "This conversation is currently running under Kiln; a concurrent manual resume is unavailable.";
  else if (!workingDirectoryAvailable(cwd)) reason = "The recorded working directory is unavailable.";
  else if (provider) {
    try {
      if (session.agentId === "cursor") {
        available = !!session.cursor?.transcript && existsSync(session.cursor.transcript) && session.runs.findLast(run => run.cursor)?.cursor?.settled === true;
      } else if (session.agentId === "antigravity") {
        // The conversation's file is only checked for, never opened ("Whether the conversation still exists").
        available = antigravityConversationExists(env, provider);
      } else if (session.agentId === "codex") {
        const rpc = new CodexHistoryRpc("codex", cwd, { ...env, ...(session.conversation?.codexHome ? { CODEX_HOME: session.conversation.codexHome } : {}) }, AbortSignal.timeout(30000));
        try { await rpc.initialize(); const response = await rpc.call<{ thread: { id: string } }>("thread/read", { threadId: provider, includeTurns: false }); available = response.thread.id === provider; } finally { await rpc.close(); }
      } else {
        available = claudeHistoryAvailability(env, provider).available;
      }
      reason = available ? "Saved provider conversation is available." : "Provider history is missing or unavailable.";
    } catch { reason = "Provider history could not be read within its deadline."; }
  }
  const saved = engine ? null : cached(work);
  const view = engine ? inspectionSnapshot(engine) : saved?.snapshot;
  const currentStop = view?.needsYou?.sessionId === session.sessionId ? view.needsYou : undefined;
  const instructions = engine && view ? instructionsFor(engine, selected, view) : saved?.handoffs?.[session.sessionId] ?? { continuation_prompt: currentStop?.resumePrompt ?? null, fresh_session_instructions: currentStop?.freshSessionPrompt.trim() ? { command: currentStop.freshSessionCommand, prompt: currentStop.freshSessionPrompt } : null };
  const owned = engine?.ownsInspectionSession(selected.id) ?? false;
  if (owned) { available = false; reason = sessionUnconfirmed ? "Kiln can't confirm whether this session is still running; a concurrent manual resume is unavailable." : "This conversation is currently owned by Kiln; a concurrent manual resume is unavailable."; }
  const instructionsRecorded = !!(engine && view || saved?.handoffs && Object.hasOwn(saved.handoffs, session.sessionId) || currentStop?.freshSessionPrompt.trim());
  const instructionReason = !instructionsRecorded || !instructions.fresh_session_instructions ? "Some saved recovery instructions are unavailable; their inspection sidecar or activity context is missing." : null;
  const hold = heldConversation(engine?.record ?? work.record, session.sessionId);
  const heldSession = hold?.target.sessionId === session.sessionId;
  const liveRun = session.runs.at(-1);
  const inDoubt = processInDoubtOf(session);
  const requiresRelease = heldSession || !!liveRun?.live && !liveRun.endedAt || inDoubt !== undefined;
  // A hold whose saved conversation can't be reopened is never released, yet once the carry-on
  // ownership check passes its fresh-session instructions are usable, with no resume command (run restart AC-CARRY-06).
  const heldFresh = !!engine && heldSession && !!hold?.history && !hold.carryOnObstacle;
  if (requiresRelease && (!engine || hold?.state !== "released")) {
    available = false;
    reason = inDoubt ?? (!engine ? "Controller disconnected; reconnect to establish safe terminal release." : hold?.reason ?? reason);
  }
  // An activity that hasn't started reopens a saved conversation only while its current choice is the one that session ran on (Kiln Phase Model Tiers AC-PICK-07).
  // With Kiln not running, the choice is resolved now from the saved record, Model defaults and the plan on disk.
  const movedTo = engine ? (engine.reopenMatchesChoice(selected.phase, session) ? undefined : engine.agentOf(selected.phase)) : cachedChoiceMove(work, view, selected.phase, session, env);
  const choiceMoved = movedTo !== undefined;
  const freshChoice = choiceMoved ? engine?.standingChoice(selected.phase) ?? (view && offlineChoice(work, view, selected.phase, env, session)) : undefined;
  if (movedTo && instructions.fresh_session_instructions) {
    // The fresh session runs on the activity's current choice, so its command names that agent.
    instructions.fresh_session_instructions = { ...instructions.fresh_session_instructions, command: newSessionCommand(movedTo, cwd, freshChoice?.launchSpec ?? "") };
  }
  if (available && movedTo) {
    available = false;
    reason = `This activity hasn't started, and its model choice is no longer the one this conversation ran on, so it isn't reopened. Start a fresh ${AGENT_NAMES[movedTo]} session with the instructions below.`;
  }
  // A stopped audit's page and this command offer the same thing: no conversation its main card says can't be gone on with (Kiln Run It Again AC-PAGE-06).
  // With Kiln not running, a card that says so only because the audit's choice had moved is judged by the choice as it stands now, above.
  const audit = currentStop?.audit;
  if (available && audit && audit.mainCard !== "reply" && (engine || audit.mainCard === "none" || audit.reopen?.state !== "available")) {
    available = false;
    reason = audit.mainCard === "none" ? "Kiln can't confirm this audit's conversation is safe to go on with. Open Kiln to see what it found." : "This audit has no conversation to go on with. Open Kiln to run the audit again.";
  }
  const historyAvailable = available;
  const resumeEnv = session.conversation?.codexHome ? { ...env, CODEX_HOME: session.conversation.codexHome } : env;
  const permitted = terminalSpending(work, view, session.agentId ?? "claude_code", session.cursor?.launchSpec ?? session.model, resumeEnv, engine, session);
  const freshPermitted = freshChoice ? terminalSpending(work, view, freshChoice.agentId, freshChoice.launchSpec ?? freshChoice.model ?? "", env, engine) : terminalSpending(work, view, session.agentId ?? "claude_code", session.cursor?.launchSpec ?? session.model, env, engine);
  if (movedTo && !freshPermitted && !owned && !requiresRelease) reason = `This activity's earlier conversation isn't reopened. Open Kiln and check ${AGENT_NAMES[movedTo]}'s billing card before starting a fresh session.`;
  if (available && !permitted) {
    available = false;
    reason = "Open Kiln and check the billing card of this conversation's account before resuming in a terminal.";
  }
  const argv = session.cursor ? ["agent", ...cursorModelArguments(session.cursor.launchSpec), "--resume", provider!] : session.agentId === "codex" ? ["codex", "resume", provider!, "--model", session.model, ...(session.effort ? ["-c", `model_reasoning_effort=${JSON.stringify(session.effort)}`] : [])] : session.agentId === "antigravity" ? ["agy", ...(provider ? antigravityResumeArguments(session) : [])] : ["claude", "--resume", provider!];
  return result({ prd_path: work.canonical, execution_id: work.record.executionId!, data: { session_id: session.sessionId, provider_session_id: provider ?? null, agent: session.agentId ?? "claude_code", phase_key: selected.phase,
    takeover: heldSession ? hold : null, terminal_readiness: requiresRelease ? { ready: available, observed_at: heldSession ? hold.observedAt : view?.liveControl?.observedAt ?? null, reason } : null,
    working_directory: cwd, resumable: available, reason, active_under_kiln: owned,
    provider_history: { state: historyAvailable ? "available" : owned ? "unknown" : "unavailable", observed_at: new Date().toISOString(), reason },
    resume_command: available ? currentStop?.resumeCommand ?? reopenCommand(cwd, session) : null,
    resume_argv: available ? argv : null, environment: session.conversation?.codexHome ? { CODEX_HOME: session.conversation.codexHome } : {}, instructions_availability: { state: instructionReason ? "unavailable" : "available", reason: instructionReason, continuation: instructions.continuation_prompt ? "available" : instructionsRecorded ? "not_required" : "unavailable" }, continuation_prompt: instructions.continuation_prompt, fresh_session_instructions: !freshPermitted || requiresRelease && !available && !heldFresh && !choiceMoved ? null : instructions.fresh_session_instructions } }, [...history.errors, ...(instructionReason ? [errorFact("state_unavailable", instructionReason)] : []), ...(!available ? [errorFact("provider_unavailable", reason)] : [])]);
  } finally { history.dispose(); }
}
/**
 * With Kiln not running (AC-PICK-07): the agent of the activity's current choice when that choice
 * has moved off the one this session ran on. While the activity hasn't started, the choice is
 * resolved now, from the record's own changes, the Model defaults file and the plan's tier on
 * disk, so a Model defaults or tier change made after Kiln stopped counts too. Undefined while
 * they match, or once it has started.
 *
 *   cachedChoiceMove(work, view, "2", codexSession, env)  // "claude_code", after Phase 2 was changed to Claude Code
 */
function cachedChoiceMove(work: SavedWork, view: Snapshot | undefined, key: string, session: SessionRecord, env: NodeJS.ProcessEnv): AgentId | undefined {
  if (!view || retainsAttempt(session)) return undefined;
  const model = notStartedRow(work, view, key);
  if (!model) return undefined;
  const sessionAgent = session.agentId ?? "claude_code";
  const now = offlineChoice(work, view, key, env, session);
  // Another agent is a move even when the saved snapshot holds no model list to resolve its model against;
  // so is Model defaults that can't be read, which leaves no model to match, as `reopenMatchesChoice` finds.
  if (!now.modelName || now.agentId !== sessionAgent) return now.agentId;
  const choice = now.listed ? now : model.choice;
  if (!choice) return sessionAgent;
  const same = choice.agentId === sessionAgent && choice.model === session.model && (choice.effort ?? undefined) === (session.effort ?? undefined);
  return same ? undefined : choice.agentId;
}

/**
 * The saved snapshot row's model for an activity that hasn't started, undefined otherwise. A
 * saved snapshot that carries no rows says nothing about whether the activity has started.
 */
function notStartedRow(work: SavedWork, view: Snapshot, key: string) {
  const rows = [...(view.activities ?? []), ...(view.phases ?? [])];
  const rowId = judgedPhase(work.record.plan ?? [], key)?.id ?? key;
  const model = (rows.find(row => row.id === key) ?? rows.find(row => row.id === rowId))?.model;
  return model?.state === "will_run_on" ? model : undefined;
}

/**
 * An activity's choice resolved now with Kiln not running (AC-PICK-07), against the model lists the
 * saved snapshot carries. `listed` is false when it holds no list for the agent the choice names,
 * so only the agent is known and the saved row decides the model. `session`: its latest
 * conversation, whose fallback stays the choice while it is used for everything.
 */
function offlineChoice(work: SavedWork, view: Snapshot, key: string, env: NodeJS.ProcessEnv, session?: SessionRecord): ActivityChoice & { listed: boolean } {
  const lists: Partial<Record<AgentId, ModelList>> = {};
  for (const agent of view.agents ?? []) {
    if (agent.models) lists[agent.agentId] = { models: agent.models.map(entry => ({ value: entry.value, resolvedModel: entry.value, displayName: entry.displayName, description: "", supportsEffort: entry.efforts.length > 0, supportedEffortLevels: entry.efforts as Effort[], supportsAutoMode: !entry.needsAutoMode, ...(entry.defaultEffort ? { defaultEffort: entry.defaultEffort } : {}) })) };
  }
  const prd = work.record.repositories.find(entry => entry.kind === "prd");
  const read = work.record.prdDirectory && readPlanAt(expandHome(prd?.worktreePath ?? work.record.settings.worktreePath), work.record.prdDirectory);
  const plan = read && read.ok ? recordedPlan(read.plan) : work.record.plan ?? [];
  // The snapshot lists every installed agent, so an absent Claude Code entry means it isn't installed; one saved before agents were listed ran Claude Code.
  const claudeCodeInstalled = view.agents ? view.agents.some(entry => entry.agentId === "claude_code" && entry.installed) : true;
  const choice = notStartedChoice({ record: work.record, plan, defaultsPath: modelDefaultsPath(env), settingsPath: prdSettingsPath(work.directory), claudeCodeInstalled, lists, session: () => undefined }, key);
  // Used for everything, a later fallback the latest launch ran on stays the choice while the settings it was chosen from stand.
  const launch = choice.everything && session?.launch;
  const used = launch && launch.fallback?.forEverything && launch.settingsRevision === settingsRevision({ defaultsPath: modelDefaultsPath(env), settingsPath: prdSettingsPath(work.directory) })
    ? launch.candidates?.find(one => one.slot === launch.fallback!.slot) : undefined;
  if (used) {
    const { slot: _slot, ...ran } = used; void _slot;
    const { from, row, ownSettings, everything } = choice;
    return { ...ran, from, ...(everything ? { everything } : {}), ...(row ? { row } : {}), ...(ownSettings ? { ownSettings } : {}), listed: !!lists[ran.agentId] };
  }
  return { ...choice, listed: !!lists[choice.agentId] };
}

/** The agent of the activity status reports, from the controller. */
function reportedAgentId(engine: Engine | undefined): string | null { return engine ? engine.inUseAgent(undefined) ?? null : null; }
/** An epoch is response identity, never a mutation authorization in this read-only release. */
export const instanceEpoch = () => randomUUID();
export const recordRevision = (record: SavedWork["record"]) => createHash("sha256").update(JSON.stringify(record)).digest("hex");

/**
 * A stop's questions about where a repository is, projected for `kiln status --json` from the
 * saved record (find repositories anywhere, "`kiln status --json`"), never the snapshot's field.
 */
export function locateFacts(record: import("../state/records.js").PrdRecord, canonical: string, control: { token: string; controls: { name: string; available: boolean; reason: string | null }[] } | undefined, phase?: { key: string; id: string }): Record<string, unknown>[] {
  // `phase`: one of several phases in progress, whose own questions these are and which the command names (Kiln Parallel Phases AC-CLI-01).
  const stopped = phase ? record.phases[phase.key]?.stop || record.billing?.hold?.phaseKey === phase.key ? phase.key : undefined : Object.entries(record.phases).find(([, facts]) => facts.stop)?.[0] ?? record.billing?.hold?.phaseKey;
  if (stopped === undefined) return [];
  const questions = record.phases[stopped]?.stop?.locate ?? (record.billing?.hold?.phaseKey === stopped ? record.billing.hold.locate : undefined) ?? [];
  const set = recordLabelSet(record, record.plan ?? []);
  const command = control?.controls.find(one => one.name === "locate-repository");
  const argv = (addressPath: string, folder: string) => control ? ["kiln", "locate-repository", canonical, addressPath, folder, ...(phase ? ["--phase", phase.id] : []), "--only-if-status-matches", control.token, "--command-id", NEW_COMMAND_ID] : null;
  return questions.map(question => {
    const available = !!command?.available;
    const next = available ? argv(question.repository, "<folder>") : null;
    return {
      kind: question.kind, address_path: question.repository, label: questionLabel(set, question.repository), phase_file: question.phaseFile ?? null,
      searched_from: question.searchedFrom, searched_to: question.searchedTo ?? null,
      checkouts: question.checkouts.map(checkout => ({ folder: checkout.folder, remote: checkout.remote, pickable: checkout.pickable, remembered: checkout.remembered === true, ...(checkout.pickable && available ? { next_argv: argv(question.repository, checkout.folder) } : {}) })),
      available, reason: available ? null : command?.reason ?? "Controller is disconnected; no executable controls.",
      next_argv: next, next_command: next ? commandText(next) : null,
    };
  });
}

/** The hold on a conversation, or the first hold when none is on it: a terminal resume waits for its release. */
function heldConversation(record: { liveControl?: import("../live/holds.js").LiveControl | undefined }, sessionId: string) {
  const holds = allHolds(record);
  return holds.find(hold => hold.target.sessionId === sessionId) ?? holds[0];
}
