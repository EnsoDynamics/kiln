// The facts the bar and the plan need that the published snapshot doesn't hold (Kiln Follow Your Run
// UI, technical design "The Plan" and "The Bar"): the Requirements rows of a run whose requirements
// side is over or never was Kiln's, how long each part's sessions ran, which audit added a phase, and
// what the phases will wait for before the build. `withRunView` works everything else out.

import { effectiveAudit, phasesBeyondInitial } from "../audit/effective-result.js";
import { recordedAuditName } from "../audit/audit-names.js";
import type { AuditStore } from "../audit/storage.js";
import { finishedRequirementRows, planOrder, type RequirementBefore } from "../requirements/rows.js";
import type { RequirementsPlan } from "../requirements/plan.js";
import { earlyReviewAgain, type RequirementsStage } from "../requirements/stages.js";
import { runTiming } from "../session/timing.js";
import { activityKeyKind } from "../state/activity-keys.js";
import { PR_PHASE_KEY, type PrdRecord } from "../state/records.js";
import { tierView } from "./activity-models.js";
import type { Engine } from "./engine.js";
import { pressedWork, reviewOf, reviewWaits, runState, stageNumber, type WorkItem } from "./run-state.js";
import type { RunFacts, SectionKey } from "./run-view.js";
import { earlyMergeStops } from "./start-card.js";
import type { TerminalAnswer } from "./terminal-answer.js";
import { finishedTerminals, ownScope, pullRequestTerminal, reviewTerminal, runAtRest, workTerminal } from "./terminal-view.js";
import { heldByOf, type WorkFacts } from "./work-cards.js";
import { planWait, ranStageRows, sessionSteps, stepsAhead, timingFor, waitingView, waivedIn, type PhaseView, type RequirementsRow, type Snapshot } from "./snapshot.js";

/**
 * Whether a stage is a row of the plan. A finished feedback session is none of its own: what it applied is
 * listed on the row before it (Kiln Requirements Stages AC-TALK-04). Nor is a stage session that ran nothing,
 * unless the person marked it done or settled it by hand, which is a stage done. One that ran again after that
 * has the same entry of the plan, and only its latest run is the row.
 */
export const shownStage = (record: PrdRecord) => (stage: RequirementsStage): boolean => !stage.pushedSha || stage.task === "review" || stage.task === "stage" && !ranAgain(record, stage)
  && (stage.ran.length > 0 || !!stage.settledByHand || record.phases[`req-${stage.activityId}`]?.waiverId !== undefined);

function ranAgain(record: PrdRecord, stage: RequirementsStage): boolean {
  const stages = record.requirements?.stages ?? [];
  return stage.key !== "kiln:next" && stages.slice(stages.indexOf(stage) + 1).some(one => one.key === stage.key && one.pushedSha !== undefined);
}

/** Whether the plan can't number a stage: one that runs before its report names it, or one done without a report while nothing says which entry of the plan it was. */
export const unnumberedRow = (record: PrdRecord, stage: RequirementsStage): boolean => stage.task === "stage" && (stage.pushedSha
  ? stage.key === "kiln:next" && !!record.requirements?.planFingerprint && !!record.requirements.standing && "unknown" in record.requirements.standing : !stage.expected);

/** Kiln's own review rows keep Kiln's names for them, before and after they run, whatever the review skill calls itself. */
export const stageTitle = (stage: RequirementsStage): string => stage.key === "kiln:early" ? "Early stakeholder review" : stage.key === "kiln:final" ? "Final stakeholder review"
  : (stage.ran[0] ?? stage.expected)?.title ?? (stage.task === "feedback" ? "Applying your feedback" : "Next stage");

/** The part of the bar an activity's sessions count in; an audit's own phases are moved to it by the caller. */
export function partOfActivity(key: string): SectionKey | undefined {
  switch (activityKeyKind(key)) {
    case "requirements": return "requirements";
    case "phase": case "preflight": case "plan_push": return "phases";
    case "audit": return "audits";
    case "final_delivery": case "merge": return "merge";
    case "run": return undefined;
  }
}

/** The rows done before Kiln, put in the plan's order around the stages that ran; before them all when the plan is no longer known. */
export function withRowsBefore(before: readonly RequirementBefore[] | undefined, rows: readonly RequirementsRow[], plan: RequirementsPlan | undefined): RequirementsRow[] {
  const behind = (before ?? []).filter(one => !rows.some(row => row.key === one.key)).map((row): RequirementsRow => ({ ...row, ...(row.key === "kiln:early" ? { addedByKiln: "early" as const } : row.key === "kiln:final" ? { addedByKiln: "final" as const } : {}), state: "done", doneBefore: true }));
  const order = plan ? planOrder(plan) : [];
  const result = [...rows];
  // From the last, so rows that stand together keep their order.
  for (const row of behind.reverse()) {
    const at = order.indexOf(row.key);
    const next = at < 0 ? 0 : result.findIndex(one => order.indexOf(one.key) > at);
    result.splice(next < 0 ? result.length : next, 0, row);
  }
  return result;
}

/**
 * The done rows of a review the PRD was sent back from: a stage follows them, so the review comes again after it
 * (Kiln Follow Your Run UI AC-PLAN-04). At that second review and once it is over (`ahead` false), a record an earlier
 * Kiln saved may hold only the first row, which then stands for both.
 */
export const passedReviews = (rows: readonly RequirementsRow[], kind: "early" | "final", ahead: boolean): RequirementsRow[] => rows.filter((row, i) => reviewOf(row) === kind && row.state === "done" && !row.doneBefore
  && rows.slice(i + 1).some(later => later.key !== "build" && later.task !== "feedback" && reviewOf(later) === undefined) && (ahead || rows.slice(i + 1).some(later => reviewOf(later) === kind)));
/**
 * Which stop's review each of the method plan's own review entries that ran was, from the record alone, since the plan can
 * have changed by the time the build runs: the last one before the build is the final review, as is one made once the
 * requirements were finished.
 */
function markOwnReviews(record: PrdRecord, rows: readonly RequirementsRow[]): void {
  const { stages, phase } = record.requirements!;
  const lastReview = stages.findLast(stage => stage.task === "review")?.key;
  for (const row of rows) {
    const at = row.activityId === undefined || reviewOf(row) ? -1 : stages.findIndex(stage => stage.activityId === row.activityId);
    if (at < 0 || stages[at]!.task !== "review") continue;
    const { key } = stages[at]!;
    const last = stages.findLastIndex(stage => stage.key === key);
    row.review = key === lastReview && phase === "closed" || stages.slice(0, last).some(stage => stage.reaches.includes("requirements_finished")) ? "final" : "early";
  }
}

function withoutPassedReviews(record: PrdRecord, rows: RequirementsRow[]): RequirementsRow[] {
  const { requirements } = record;
  if (requirements) markOwnReviews(record, rows);
  return (["early", "final"] as const).reduce((all, kind) => {
    // A record can't say whether the design is written; the early review comes again only before it.
    const passed = passedReviews(all, kind, kind === "final" ? requirements?.phase === "stages" : requirements?.phase === "stages" && earlyReviewAgain(requirements, false) !== undefined);
    const left = all.filter(row => !passed.includes(row));
    const feedback = passed.flatMap(row => row.feedback ?? []);
    const again = feedback.length ? left.findLast(row => reviewOf(row) === kind) : undefined;
    return again ? left.map(row => row === again ? { ...row, feedback: [...feedback, ...(row.feedback ?? [])] } : row) : left;
  }, rows);
}

/**
 * Lists feedback applied after a row on that row, or on the latest done row when the session that applied it
 * ran nothing (Kiln Requirements Stages AC-TALK-04), with the session of its own that worked it in.
 */
export function listFeedback(record: PrdRecord, rows: readonly RequirementsRow[]): void {
  const { stages, feedback } = record.requirements!;
  const shown = stages.filter(shownStage(record));
  for (const message of feedback) {
    if (message.state !== "applied" || !message.appliedAt || !message.appliedCommit) continue;
    const by = stages.findIndex(stage => stage.activityId === message.appliedBy);
    const session = stages[by]?.task === "feedback" && record.phases[`req-${message.appliedBy}`]?.sessionIds.length ? `req-${message.appliedBy}` : undefined;
    // Feedback applied before any shown row, such as feedback sent before the first stage launched, is listed on the first row after it.
    const host = stages.slice(0, by < 0 ? stages.length : by + 1).findLast(stage => stage.pushedSha && shown.includes(stage)) ?? stages.slice(by + 1).find(stage => shown.includes(stage));
    const row = host ? rows.find(one => one.activityId === host.activityId) : rows[0];
    if (row) (row.feedback ??= []).push({ sentAt: message.at, appliedAt: message.appliedAt, commit: message.appliedCommit, ...(session ? { session } : {}) });
  }
}

/** A finished requirements session with no row of its own: one that worked feedback in, or a stage or review that ran again since. */
export const endedStage = (record: PrdRecord, rows: readonly RequirementsRow[]) => (stage: RequirementsStage): boolean =>
  !!stage.pushedSha && !!record.phases[`req-${stage.activityId}`]?.sessionIds.length && !rows.some(row => row.activityId === stage.activityId);

/** The Requirements rows a record keeps: the stages that ran and those done before Kiln. `ran` gives what only the sessions know. */
export function recordedRequirementRows(record: PrdRecord, ran: (stage: RequirementsStage) => Partial<RequirementsRow>, plan?: RequirementsPlan): RequirementsRow[] {
  const rows = recordedStages(record, (record.requirements?.stages ?? []).filter(shownStage(record)).filter(stage => stage.task !== "feedback" && stage.pushedSha), ran);
  if (record.requirements) listFeedback(record, rows);
  return withoutPassedReviews(record, withRowsBefore(record.requirementsBefore, rows, plan));
}

/** Stages of a record as rows. */
export function recordedStages(record: PrdRecord, stages: readonly RequirementsStage[], ran: (stage: RequirementsStage) => Partial<RequirementsRow>): RequirementsRow[] {
  return stages.map((stage): RequirementsRow => {
    const facts = record.phases[`req-${stage.activityId}`];
    const skill = stage.ran[0] ?? stage.expected;
    const waived = facts?.waiverId ? waivedIn(record, `req-${stage.activityId}`, true).facts.waivedChecks : undefined;
    return { key: stage.key, activityId: stage.activityId, title: stageTitle(stage), ...(skill ? { skill: skill.skill } : {}), reaches: stage.reaches, ...(stage.key === "kiln:early" ? { addedByKiln: "early" as const } : stage.key === "kiln:final" ? { addedByKiln: "final" as const } : {}),
      state: "done", startedAt: stage.startedAt, ...(facts?.doneAt ? { finishedAt: facts.doneAt } : {}), ...(stage.task === "review" && !facts?.sessionIds.length ? { noSession: true as const } : {}), ...(waived ? { waivedChecks: waived } : {}), ...ran(stage) };
  });
}

/** Whether a stage is a review made again, after feedback or a recheck: its first making was pushed. */
const madeAgain = (record: PrdRecord, stage: RequirementsStage): boolean => stage.task === "review" && !stage.pushedSha
  && !!record.requirements?.stages.some(one => one !== stage && one.key === stage.key && one.pushedSha && one.startedAt < stage.startedAt);

/** Whether the header has no name for a stage, so its state stands alone: feedback, or a review made again. */
export function unnamedStage(record: PrdRecord, key: string): boolean {
  const stage = record.requirements?.stages.find(one => `req-${one.activityId}` === key);
  return !!stage && (stage.task === "feedback" || madeAgain(record, stage));
}

/**
 * A recorded stage's number in the plan as the header counts it, for a reader with only the record; undefined for
 * one the plan doesn't number, and for feedback or a review made again, which the header doesn't name.
 *
 *   recordedStageNumber(record, "req-7f3a")  // 3
 */
export function recordedStageNumber(record: PrdRecord, key: string): number | undefined {
  if (!record.requirements?.planFingerprint || unnamedStage(record, key)) return undefined;
  const rows = withoutPassedReviews(record, withRowsBefore(record.requirementsBefore, record.requirements.stages.filter(shownStage(record)).map((stage): RequirementsRow => ({
    key: stage.key, activityId: stage.activityId, title: stageTitle(stage), state: stage.pushedSha ? "done" : "running", ...(stage.task === "feedback" ? { task: "feedback" as const } : {}),
    ...(unnumberedRow(record, stage) ? { unnumbered: true as const } : {}), ...(stage.key === "kiln:early" ? { addedByKiln: "early" as const } : stage.key === "kiln:final" ? { addedByKiln: "final" as const } : {}) })), undefined));
  const row = rows.find(one => one.activityId !== undefined && `req-${one.activityId}` === key);
  return row && stageNumber(rows, row);
}

/**
 * Recorded work in a sentence, for a reader with only the record: a stage by its number or, without
 * one, by its title, and work with no number of its own by what it is.
 *
 *   recordedWorkName(record, "req-7f3a")  // "stage 3"
 */
export function recordedWorkName(record: PrdRecord, key: string): string {
  const audit = record.completionAudits?.activities.find(one => `audit-${one.activityId}` === key);
  if (audit) return recordedAuditName(record, audit).sentence;
  switch (activityKeyKind(key)) {
    case "requirements": {
      const stage = record.requirements?.stages.find(one => `req-${one.activityId}` === key);
      if (stage && unnamedStage(record, key)) return stage.task === "feedback" ? "your feedback" : "the review";
      const number = recordedStageNumber(record, key);
      return number !== undefined ? `stage ${number}` : stage ? stageTitle(stage) : "the next stage";
    }
    case "preflight": return "preflight";
    case "final_delivery": return "the pull request";
    case "merge": return "the merge";
    case "plan_push": return "the plan push";
    case "run": return "the run";
    default: return `phase ${key}`;
  }
}

/** The Requirements rows once the requirements side is no longer published, or never was; undefined gives the one row, **Requirements**. */
function requirementRows(engine: Engine): RequirementsRow[] | undefined {
  const { record } = engine;
  if (record.requirements) {
    const ran = ranStageRows(engine).filter(row => row.task !== "feedback");
    listFeedback(record, ran);
    const rows = withoutPassedReviews(record, withRowsBefore(record.requirementsBefore, ran, engine.requirementsPlan));
    return rows.length ? rows : undefined;
  }
  if (record.requirementsBefore?.length) return withRowsBefore(record.requirementsBefore, [], undefined);
  if (record.startedAt === undefined && engine.finishedRequirementsPlan) return withRowsBefore(finishedRequirementRows(engine.finishedRequirementsPlan), [], engine.finishedRequirementsPlan);
  return engine.earlierRuns().requirementRows;
}

/** The phases this execution's audits added, each with its audit: those the result names, or beyond the audit's first look at the plan until it has one. */
function addedBy(engine: Engine, store?: Pick<AuditStore, "read">): Record<string, string> {
  const added: Record<string, string> = {};
  if (engine.record.completionAudits?.policy === "legacy_complete") return added;
  for (const activity of engine.record.completionAudits?.activities ?? []) {
    if (!activity.snapshots[0]) continue;
    let ids: string[];
    // Saved evidence that can't be read is reported by the audit's own row; its phases then stand in Phases, never a page that fails.
    try { ids = effectiveAudit(engine.stateDirectory, activity, store)?.completionPhases() ?? phasesBeyondInitial(engine.stateDirectory, activity, engine.record.plan ?? [], store); } catch { continue; }
    for (const id of ids) added[id] ??= `audit-${activity.activityId}`;
  }
  return added;
}

/** Each part's running time over its own sessions, with the earlier runs' in Requirements and Phases; a part with no session of Kiln's has none. */
function sectionMs(engine: Engine, snapshot: Snapshot, added: Record<string, string>): NonNullable<RunFacts["sectionMs"]> {
  const { startedAt, phases } = engine.record;
  const times: NonNullable<RunFacts["sectionMs"]> = {};
  if (startedAt === undefined) return times;
  const now = new Date().toISOString();
  const until = snapshot.feature.completeUntil ?? (snapshot.feature.workingAgain ? undefined : snapshot.feature.completedAt) ?? now;
  const keys: Partial<Record<SectionKey, string[]>> = {};
  const plan = engine.record.plan ?? [];
  // A phase an audit added and that was then split: its parts are the audit's too.
  const audited = (id: string): boolean => { if (added[id] !== undefined) return true; const parent = plan.find(phase => phase.splitInto?.includes(id)); return !!parent && audited(parent.id); };
  for (const key of Object.keys(phases)) {
    const part = partOfActivity(key);
    if (part) (keys[part === "phases" && (audited(key) || audited(engine.judgedId(key))) ? "audits" : part] ??= []).push(key);
  }
  for (const [part, own] of Object.entries(keys) as [SectionKey, string[]][]) {
    const { runs } = engine.sessionRuns(own);
    // The merge runs after the build is complete, and a push of new phases' plan can be open beside it.
    if (runs.length) times[part] = runTiming(runs, startedAt, part === "merge" && !snapshot.feature.completeUntil ? now : until).runningMs;
  }
  const earlier = engine.earlierRuns();
  if (earlier.requirementsMs !== undefined) times.requirements = (times.requirements ?? 0) + earlier.requirementsMs;
  if (earlier.phasesMs !== undefined) times.phases = (times.phases ?? 0) + earlier.phasesMs;
  return times;
}

/** The branches that received a repository's work by early merges alone, so no final pull request or finished branch names them. */
function earlyBases(record: PrdRecord): string[] {
  const named = new Set([...(record.pullRequests ?? []), ...(record.mergedBranches ?? [])].map(one => one.repository));
  const targets = new Set(record.repositories.filter(one => one.setupCompletedAt && !named.has(one.name)).map(one => `github.com/${one.github}`.toLowerCase()));
  return [...new Set((record.developmentDelivery?.checkpoints ?? []).filter(one => one.merge && targets.has(one.target.repository)).map(one => one.target.baseBranch))];
}

/** The phases planned while the final review is ahead or its feedback is worked in, which the snapshot lists only at that review. */
function plannedPhases(engine: Engine): PhaseView[] | undefined {
  if (!engine.plannedPhases?.ok) return undefined;
  const headsUps = new Map(engine.headsUps().map(one => [one.key, one.forecast]));
  return engine.shownPlan.map(phase => {
    const base = { id: phase.id, title: phase.title, file: phase.file, finishedByPerson: false, ...(phase.attended ? { attended: phase.attended } : {}), ...(engine.multiRepository && phase.repositories.length ? { repositories: phase.repositories } : {}) };
    if (phase.splitInto !== undefined) return { ...base, state: "split" as const, splitInto: phase.splitInto };
    const model = engine.activityModel(phase.id, { finished: phase.closed });
    return { ...base, state: phase.closed ? "done" as const : "planned" as const, tier: tierView(phase), model: phase.closed ? model : { ...model, ...engine.modelControls(phase.id, `Phase ${phase.id}`, model), ...(headsUps.has(phase.id) ? { forecast: headsUps.get(phase.id)! } : {}) } };
  });
}

/** What work that isn't going on waits for, whichever kind it is (AC-STOP-03, AC-STOP-04). */
function holding(engine: Engine, key: string): Pick<WorkFacts, "heldBy"> {
  const held = engine.record.phases[key]?.wait || engine.headerPhaseState(key) === "interrupted" ? heldByOf(engine.goesOnHeldBy(key)) : undefined;
  return held ? { heldBy: held } : {};
}

/** What pressing Resume Kiln leaves in this work's way (AC-STOP-03). */
function afterResume(engine: Engine, key: string): Pick<WorkFacts, "afterResume"> {
  const then = heldByOf(engine.goesOnHeldBy(key, true)) ?? (!engine.record.phases[key]?.wait && engine.interruptedConversationGone(key) ? activityKeyKind(key) === "preflight" ? "ended" as const : "gone" as const : undefined);
  return then ? { afterResume: then } : {};
}

/** What each piece of work in progress says and does, and what a terminal can do about it. A phase its session split goes by the part's id, as its card does. */
function workFacts(engine: Engine, snapshot: Snapshot, work: readonly WorkItem[], pullRequest: TerminalAnswer | undefined): NonNullable<RunFacts["work"]> {
  const facts: Record<string, WorkFacts> = {};
  const reviewed = new Set((engine.restartReview ? pressedWork(engine.restartReview) : []).map(one => one.activityKey));
  const keys = new Set([...engine.phasesInProgress(), ...[engine.preflightBeside, engine.workBehind, engine.stoppedBeside, engine.current?.phaseKey, engine.stoppedPhaseKey(), engine.waitingPhaseKey()].filter(key => key !== undefined), ...reviewed]);
  for (const key of keys) {
    engine.forPhase(ownScope(engine, key), () => {
      const current = engine.current?.phaseKey === key ? engine.current : undefined;
      const session = current ? current.session : engine.latestSession(key);
      const agentId = session ? session.agentId ?? "claude_code" : engine.activityModel(key, { finished: false }).choice?.agentId;
      facts[engine.judgedId(key)] = {
        ...(agentId ? { agentId } : {}),
        stage: current?.processRunning ? "running" : engine.finishingUp(key) ? "checking" : "preparing",
        ...(engine.sessionOpening ? { opening: true as const } : {}),
        ...(engine.preparesFirst(key) ? { preparesFirst: true as const } : {}),
        ...(engine.givesPlaceBack(key) ? { givesPlaceBack: true as const } : {}),
        ...(!engine.takesMessages(session ?? (agentId ? { agentId } : {})) ? { takesNoMessages: true as const } : {}),
        ...(session ? { activity: engine.agentActivity(session) } : {}),
        // A plan or readiness problem saved on work that is done is the next step's.
        name: ["plan", "selection"].includes(engine.record.phases[key]?.stop?.kind ?? "") ? engine.heldUpBy(key) : engine.nameInSentence(key),
        ...holding(engine, key),
        ...(reviewed.has(key) ? afterResume(engine, key) : {}),
        ...(session && !current && activityKeyKind(key) === "phase" ? { steps: sessionSteps(engine, key, session) } : {}),
        // A snapshot that reads as paused for Resume Kiln names no wait of its own (AC-STOP-04).
        ...(reviewed.has(key) && engine.record.phases[key]?.wait ? { waiting: waitingView(engine, key)! } : {}),
      };
    });
  }
  for (const item of work) {
    const terminal = workTerminal(engine, snapshot, item);
    if (terminal) facts[item.key] = { ...(facts[item.key] ?? { stage: "preparing" }), terminal };
  }
  // The card of a waiting pull request stands below a push of the plan and beside a preparation, which are the work in progress then.
  if (pullRequest) facts.merge = { ...(facts.merge ?? { stage: "preparing" }), terminal: pullRequest };
  return facts;
}

/** The sessions of each activity that ran more than one. A phase its session split goes by the part's id. */
function severalSessions(engine: Engine): NonNullable<RunFacts["sessions"]> {
  const several = Object.entries(engine.record.phases).filter(([, facts]) => facts.sessionIds.length > 1);
  return Object.fromEntries(several.flatMap(([key]) => {
    const ran = engine.sessionStarts(key);
    return ran.length > 1 ? [[engine.judgedId(key), ran]] : [];
  }));
}

export function runFacts(engine: Engine, snapshot: Snapshot, { includeTiming, auditStore }: { includeTiming: boolean; auditStore?: Pick<AuditStore, "read"> }): RunFacts {
  const { record } = engine;
  const facts: RunFacts = {};
  const furthest = engine.furthestReached;
  if (furthest !== undefined) facts.furthest = furthest;
  if (!snapshot.requirements) { const rows = requirementRows(engine); if (rows) facts.requirementRows = rows; }
  const standing = record.requirements?.standing;
  if (standing && "milestones" in standing) facts.milestones = standing.milestones.map(one => one.name);
  const planned = plannedPhases(engine);
  if (planned) facts.plannedPhases = planned;
  if (engine.reviewRepositories?.paused) facts.pausedStart = engine.reviewRepositories.paused;
  if (engine.checkingRepositories !== undefined) facts.checkingRepositories = engine.checkingRepositories;
  const added = addedBy(engine, auditStore);
  if (Object.keys(added).length) facts.addedBy = added;
  facts.sectionMs = sectionMs(engine, snapshot, added);
  // A session that has no row keeps its page (Kiln Follow Your Run UI AC-SESSION-01).
  const ended = record.requirements ? ranStageRows(engine, undefined, endedStage(record, snapshot.requirements?.rows ?? facts.requirementRows ?? [])) : snapshot.requirements ? [] : engine.earlierRuns().endedStages ?? [];
  if (ended.length) facts.endedStages = ended;
  if (includeTiming) for (const row of [...facts.requirementRows ?? [], ...ended]) if (row.activityId && row.runningMs === undefined) {
    const keys = [`req-${row.activityId}`];
    if (!engine.sessionRuns(keys).runs.length) continue;
    const timing = timingFor(engine, keys, row.startedAt, row.finishedAt)!;
    row.runningMs = timing.runningMs;
    // Its session page says how long it ran, as while the requirements were open (Kiln Follow Your Run UI AC-SESSION-01).
    if (row.finishedAt) row.timing = timing;
  }
  // The run stops where a phase merges early and that isn't allowed there, as the Settings tab says before the start (AC-JOURNEY-04).
  const early = earlyMergeStops(engine.shownPlan, undefined, snapshot.settings.earlyMerges?.on ? snapshot.settingsRows.mergeBranches : undefined);
  if (early.length) facts.earlyMergeStops = early;
  const holding = record.completedAt !== undefined && !snapshot.feature.workingAgain ? 0 : engine.itemsHoldingPullRequest(auditStore);
  if (holding) facts.holdingItems = holding;
  if (record.closedBefore) facts.closedBefore = record.closedBefore;
  const landed = earlyBases(record);
  if (landed.length) facts.earlyBases = landed;
  const run = runState(snapshot);
  const atRest = runAtRest(engine, snapshot, run);
  const waits = pullRequestTerminal(engine, snapshot, atRest);
  facts.work = workFacts(engine, snapshot, run.work, waits);
  // The check for new phases after a push has no card, and the push's own session is finished work.
  const uncarded = finishedTerminals(engine, atRest, new Set(run.work.filter(item => item.kind !== "checking" && item.kind !== "preparing").map(item => item.key)));
  // While the pull request waits, its own session's page gives what the merge's card does, and the session that wrote a waiting review what the Review tab does: neither is finished work.
  if (waits) uncarded[PR_PHASE_KEY] = waits;
  const wrote = engine.reviewHandBack();
  const review = wrote && reviewTerminal(engine);
  // A feedback session after it hands the review back, and the session that wrote it stands for the same review.
  if (review) for (const key of [engine.judgedId(wrote.key), ...run.work.filter(item => reviewWaits(snapshot, item) && engine.latestSession(engine.factsKeyOf(item.key))).map(item => item.key)]) uncarded[key] = review;
  if (Object.keys(uncarded).length) facts.sessionTerminals = uncarded;
  facts.stepsAhead = phase => stepsAhead(engine, phase);
  const together = engine.startsTogether();
  if (together.length > 1 || together.length && engine.preflightBeside !== undefined) facts.startsTogether = together;
  const sessions = severalSessions(engine);
  if (Object.keys(sessions).length) facts.sessions = sessions;
  const ahead = engine.scheduleAhead();
  if (ahead) {
    const plan = engine.shownPlan;
    facts.waits = Object.fromEntries(plan.filter(phase => phase.splitInto === undefined).map(phase => {
      const wait = ahead.waits.get(phase.id);
      return [phase.id, { ...(wait ? { waits: planWait(engine, plan, wait, new Map()) } : {}), ...(phase.runsAlone ? { runsAlone: phase.runsAlone } : {}) }];
    }));
  }
  return facts;
}
