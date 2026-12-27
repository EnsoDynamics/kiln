// The bar, the header line and the plan of a PRD's pages (Kiln Follow Your Run UI, technical design
// "The Bar and the Header" and "The Plan"), worked out once from the published snapshot and the few
// facts only the engine has. Pure: no clock, no files and no Node imports, so the page, the sample
// snapshots and the tests all call the same function.

import type { ModelView, TierView } from "./activity-models.js";
import { CHECKING_SESSION, listed, phasesWord, planWaitLine, type PlanWaitView, type RunsAloneView } from "./parallel-view.js";
import { countedStages, delivered, finishedRunWaits, heldByPlan, mergeHeldByExit, mergesByItself, piecesInProgress, planNumber, pullRequestsWait, unconfirmedPull, reviewWaits, runState, stageKeyOf, stopOf, stopsAtEarlyReview, stageRow, waitingPulls, pullNumbers, refreshWords, reviewOf, workName, workNames, workTitle, type RunState, type RunStateName, type WorkItem, type WorkState } from "./run-state.js";
import { runWords } from "./run-words.js";
import { requirementsBegun, startCard, type EarlyMergeStop } from "./start-card.js";
import type { Timing } from "../session/timing.js";
import type { PhaseInProgressView, PhaseView, RequirementsRow, Snapshot } from "./snapshot.js";
import { activityKeyKind } from "../state/activity-keys.js";
import { runStopLine } from "./stop-words.js";
import { ranNoSession } from "./stop-words.js";
import { HOLD_CHECK } from "./waivers.js";
import { pausesBeforeNext, pauseWords, restartView, feedbackAhead, underPauseAfter, workCards, workHeading, type WorkCardView, type WorkFacts } from "./work-cards.js";

export type SectionKey = "requirements" | "phases" | "audits" | "merge";
export type RunPage = "start" | "run";

/** What only the engine can tell the run view. */
export interface RunFacts {
  /** The furthest position saved for this execution, from 0 to 1. */
  furthest?: number;
  /** The Requirements rows when the snapshot has no requirements of its own: a run from finished documents, or one whose build has started. */
  requirementRows?: RequirementsRow[];
  /** The phases planned while the snapshot lists none yet: before the final review, or while its feedback is worked in. */
  plannedPhases?: PhaseView[];
  /** How many repositories a check the person waits for is reading at the final review (Kiln Start the Build Repositories AC-HOLD-04). */
  pausedStart?: import("./start-from.js").StartPause; checkingRepositories?: number;
  /** The milestones the requirements have reached, which fill the first part while there is no plan. */
  milestones?: readonly string[];
  /** Each part's own running time; absent when no session of Kiln's ran in it. */
  sectionMs?: Partial<Record<SectionKey, number>>;
  /** The phases this execution's audits added, each with the key of the audit that added it. */
  addedBy?: Readonly<Record<string, string>>;
  /** What each phase waits for before the build has started, asked of the schedule as soon as the phases are planned. */
  waits?: Readonly<Record<string, { waits?: PlanWaitView; runsAlone?: RunsAloneView }>>;
  /** What each piece of work in progress says and does, by its key. */
  work?: Readonly<Record<string, WorkFacts>>;
  /** The steps a phase that hasn't started will go through, the ones it skips marked. */
  stepsAhead?: (phase: string) => WorkCardView["steps"];
  /** The phases still to finish that merge early where that isn't allowed: the run stops at each. */
  earlyMergeStops?: EarlyMergeStop[];
  /** How many items the audits left for the person still hold the run before its pull request. */
  holdingItems?: number;
  /** The phases closed before this run first read its plan; one closed by hand since was done during it. */
  closedBefore?: readonly string[];
  /** The branches a repository's work went into by early merges alone. */
  earlyBases?: string[];
  /** With no phase in progress, the phases that would start together, when there is more than one. */
  startsTogether?: string[];
  /** The sessions of each activity that had more than one, oldest first, by its key. */
  sessions?: Snapshot["sessions"];
  /** What a terminal can do with each activity's conversation that has no card now, by its key. */
  sessionTerminals?: Snapshot["sessionTerminals"];
  /** Finished requirements sessions with no row in the plan. */
  endedStages?: RequirementsRow[];
}

export interface JourneyPart {
  key: SectionKey;
  title: string;
  words: string;
  /** Set on a part that is over and whose sessions Kiln ran: how long they ran, which the page writes after `words`. */
  runningMs?: number;
  done: boolean;
}
export interface JourneyMarker {
  words: string;
  /** While the connection is lost, for a state that can move on by itself. */
  lastKnown?: string;
  state: RunStateName;
  /** Where pressing it goes: the start card, the card above the others, the offer of new phases, or one piece of work's card. */
  target: { place: "start" | "stop" | "offer" } | { place: "work"; key: string };
}
export interface JourneyView { parts: JourneyPart[]; /** How far the bar is filled, from 0 to 1. */ fill: number; marker: JourneyMarker }

export interface RunHeaderView {
  state: RunStateName;
  words: string;
  /** Whether the state can move on by itself, so a lost connection makes it only the last known one. */
  moves: boolean;
  /** Beside the state: what Kiln waits for, the next stop, what starts next, or that nothing is needed. `at` is when the merge happened. */
  beside?: { label?: string; value: string; at?: string };
}

export type PlanRowKind = "requirements" | "stage" | "review" | "next_stage" | "preflight" | "phase" | "split" | "delivery_audit" | "test_audit" | "plan_push" | "merge";
export type PlanRowState = WorkState | "merging" | "done" | "next" | "planned" | "skipped" | "split";
export interface PlanRowView {
  key: string;
  kind: PlanRowKind;
  circle: string;
  title: string;
  state: PlanRowState;
  pill: string;
  /** Finished or passed over before Kiln's run began. */
  doneBefore?: true;
  tags?: { text: string; why?: string }[];
  /** What a row that hasn't started waits for. */
  waits?: string;
  /** What the row does. */
  line?: string;
  model?: ModelView;
  runningMs?: number;
  timing?: Timing;
  startedAt?: string;
  doneAt?: string;
  /** The activity whose session page the title opens. */
  session?: string;
  /** The earlier run the session belongs to. */
  execution?: string;
  /** What was waived on the final pull request, which its row keeps once the merge's session is the one it shows. */
  waived?: Pick<PhaseView, "waivedChecks" | "warnings">;
  /** Not a piece of its section: no number, and left out of its count. */
  uncounted?: true;
  /** Where the page finds the row's own details: the list of the snapshot and the row's id there. */
  source?: { list: "requirements" | "activities" | "documents"; id: string };
}
export interface PlanSection {
  key: SectionKey;
  title: string;
  count?: string;
  standing?: string;
  /** With the section over: how long its own sessions ran, in place of `standing`. */
  runningMs?: number;
  done: boolean;
  /** Whether the page opens it before a person has. */
  open: boolean;
  rows: PlanRowView[];
  /** What stands in place of rows that can't be listed yet. */
  line?: string;
}
export interface PlanView {
  sections: PlanSection[];
  /** The Plan tab's own count: "2 of 9 stages" until the phases are planned, then "2 of 8 phases". */
  count?: string;
  /** Requirements rows of a run whose own requirements side is not published, which the page reads details from. */
  requirementRows?: RequirementsRow[];
  /** The phases drawn while the snapshot lists none yet, read the same way: each with its file, its tier and its model's Change. */
  plannedPhases?: PhaseView[];
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
const phaseRow = (row: PhaseView) => (row.kind ?? "implementation") === "implementation";
const isAudit = (row: PhaseView): boolean => row.kind === "delivery_audit" || row.kind === "test_audit";
const PILLS: Record<PlanRowState, string> = { needs_you: "Needs you", interrupted: "Interrupted", running: "Running", pausing: "Pausing", paused: "Paused", waiting: "Waiting for usage", unconfirmed: CHECKING_SESSION, merging: "Merging", done: "Done", next: "Next", planned: "Planned", skipped: "Skipped", split: "Split" };
const isWork = (state: PlanRowState): state is WorkState | "merging" => state in STANDING;
const STANDING: Record<WorkState | "merging", string> = { needs_you: "waiting for you", interrupted: "waiting for you", running: "running", pausing: "pausing", paused: "paused", waiting: "waiting for usage", unconfirmed: "being checked", merging: "merging" };
/** The states that can move on by themselves while the page can't hear from Kiln. */
const MOVES: ReadonlySet<RunStateName> = new Set(["setting_up", "running", "pausing", "waiting", "unconfirmed", "nothing_in_progress"]);

interface Reading { snapshot: Snapshot; facts: RunFacts; run: RunState; work: Map<string, WorkState>; requirements: RequirementsRow[]; held: boolean }

/** The build has started once the requirements are over and the run is under way. */
const buildStarted = (snapshot: Snapshot) => snapshot.feature.state !== "not_started" && !snapshot.requirements;

/** Which page a PRD's state has: before Start and at a review the start page, also when the session working its feedback in stops, waits or is held; otherwise the run page. */
export function pageOf(snapshot: Snapshot): RunPage {
  const { state } = snapshot.feature;
  return state === "not_started" || state === "early_review" || state === "final_review" || state !== "folder_missing" && snapshot.requirements?.atReview !== undefined ? "start" : "run";
}

/**
 * Publishes the bar, the header line and the plan on a snapshot built without them.
 *
 *   withRunView(running).header   // { state: "running", words: "Running phase 3", moves: true, beside: { label: "Next stop for you", value: "The final pull request, after the audits" } }
 */
export function withRunView(snapshot: Snapshot, facts: RunFacts = {}): Snapshot {
  const run = runState(snapshot);
  const start = startCard(snapshot, facts);
  if (start) snapshot.start = start; else delete snapshot.start;
  const reading: Reading = {
    snapshot, facts, run, work: new Map(run.work.map(item => [item.key, item.state])),
    requirements: (snapshot.requirements?.rows ?? facts.requirementRows ?? [{ key: "requirements", title: "Requirements", state: "done", doneBefore: true }]).filter(row => row.key !== "build"),
    held: heldRun(snapshot, run),
  };
  const sections = planSections(reading);
  const plan: PlanView = { sections, ...countOf(reading, sections), ...(!snapshot.requirements && facts.requirementRows ? { requirementRows: facts.requirementRows } : {}), ...(facts.plannedPhases && planPhases(reading).rows === facts.plannedPhases ? { plannedPhases: facts.plannedPhases } : {}) };
  snapshot.plan = plan;
  snapshot.header = headerLine(reading, sections);
  snapshot.journey = journeyOf(reading, sections);
  snapshot.page = pageOf(snapshot);
  // What goes on after a pause or a restart is the work itself: a preflight that would run first is passed over.
  const next = nextUp(reading, sections);
  if (facts.sessions) snapshot.sessions = facts.sessions;
  snapshot.work = workCards(snapshot, run, facts.work ?? {}, sections.flatMap(one => one.rows), next, facts.stepsAhead);
  const heading = workHeading(snapshot, run, next, facts.startsTogether);
  if (heading) snapshot.workHeading = heading;
  const restart = restartView(snapshot, run, sections.flatMap(one => one.rows), snapshot.work, facts.work);
  if (restart) snapshot.restart = restart;
  if (snapshot.runStops?.length) snapshot.runStopLine = runStopLine(snapshot.runStops.map(stop => stopOf(stop.title)), (snapshot.inProgress ?? []).map(one => ({ id: one.phaseId, state: one.launchHeldByBilling ? "held" : one.resumeHeldBy ? "held" : finishesFirst(one) ? "running" : one.headerState, mergesBack: one.workspace.branch !== snapshot.settings.featureBranch })));
  if (facts.endedStages) snapshot.endedStages = facts.endedStages;
  if (facts.sessionTerminals) snapshot.sessionTerminals = facts.sessionTerminals;
  const words = pauseWords(snapshot, run, facts.work ?? {});
  if (words) snapshot.pause.words = words;
  return snapshot;
}

/** A phase the run's Pause now lets finish, as one on Codex: it reads as pausing, and it carries on until it is done (AC-STOP-03). */
const finishesFirst = (phase: PhaseInProgressView): boolean => phase.headerState === "pausing" && !phase.liveControl?.pauseNow;

/** Whether anything holds the whole run, so no row says Next. */
function heldRun(snapshot: Snapshot, run: RunState): boolean {
  return snapshot.feature.state === "paused" || snapshot.pause.active || !!snapshot.pause.run || !!run.runStop || !!run.resumeKiln || !!snapshot.exit?.holds
    || run.work.some(item => item.state === "pausing");
}

// ---- The plan -------------------------------------------------------------------------------

function planSections(reading: Reading): PlanSection[] {
  const requirements = requirementsSection(reading);
  const phases = phasesSection(reading);
  const audits = auditsSection(reading);
  const merge = mergeSection(reading);
  const sections = [requirements, phases, audits, merge];
  markNext(reading, sections);
  for (const section of sections) {
    for (const row of section.rows) row.pill = row.doneBefore ? "Done before Kiln" : PILLS[row.state];
    Object.assign(section, standingOf(reading, section, sections));
    // A preflight or the push of the plan, still to run or under way, keeps a part open whose every piece is done.
    const beside = section.rows.some(row => row.uncounted && row.kind !== "split" && row.state !== "done" && row.state !== "skipped");
    section.open = (!section.done || beside) && !(section.key === "requirements" && (reading.snapshot.feature.state === "final_review" || reading.snapshot.requirements?.atReview === "final"));
  }
  return sections;
}

const counted = (rows: readonly PlanRowView[]) => rows.filter(row => !row.uncounted);
const allDone = (rows: readonly PlanRowView[]) => { const pieces = counted(rows).filter(row => row.state !== "skipped"); return pieces.length > 0 && pieces.every(row => row.state === "done"); };
const section = (key: SectionKey, title: string, rows: PlanRowView[], done = allDone(rows)): PlanSection => ({ key, title, rows, done, open: true });

function requirementsSection(reading: Reading): PlanSection {
  const { snapshot, run } = reading;
  const pieces = countedStages(reading.requirements);
  const rows: PlanRowView[] = [];
  const placed = new Set<string>();
  // The review the person is at isn't over until they carry on from it, and feedback is worked in under it.
  const at = snapshot.requirements?.atReview;
  const reviewWork = run.work.find(item => item.kind === "review" || item.kind === "feedback" || item.kind === "refresh");
  // While its feedback or its refresh waits for a session, the review is what comes next, not work that is done.
  const reviewAhead = at !== undefined && !snapshot.requirements?.review && !reviewWork;
  for (const row of reading.requirements) {
    if (row.task === "feedback" || row.key === "requirements" && !row.doneBefore) continue;
    // A review made again is the same row, with its latest session.
    const review = reviewOf(row);
    if (review) { if (placed.has(review)) continue; placed.add(review); }
    const latest = review ? reading.requirements.findLast(one => reviewOf(one) === review)! : row;
    const key = stageKeyOf(latest);
    const number = pieces.includes(row) ? pieces.indexOf(row) + 1 : undefined;
    const reviewing = review !== undefined && review === at;
    const state: PlanRowState = latest.doneBefore ? "done" : reviewing && reviewWork ? reviewWork.state : reading.work.get(key) ?? (latest.state === "done" ? reviewing && reviewAhead ? "planned" : "done" : latest.state === "needs_you" || latest.state === "waiting" ? latest.state : "planned");
    // One that is only refreshed, or whose feedback leads on to the build, isn't a stop: Kiln goes on from it.
    const waits = review === "final" ? snapshot.requirements?.afterFinalFeedback !== "build" || !!snapshot.requirements.afterFinalFeedbackNeedsConfirmation : review === "early" && stopsAtEarlyReview(snapshot) && !(at === "early" && !snapshot.requirements?.returnsToReview);
    const ahead = state === "planned";
    rows.push({
      key, kind: row.key === "requirements" ? "requirements" : review ? "review" : number ? "stage" : "next_stage",
      circle: number ? `R${number}` : "R", title: row.title, state, pill: "",
      ...(latest.doneBefore ? { doneBefore: true as const } : {}),
      ...(ahead && waits ? { tags: [{ text: "Waits for you" }] } : {}),
      ...(row.skill ? { line: row.skill } : {}),
      ...(latest.model ? { model: latest.model } : {}),
      ...(latest.runningMs !== undefined ? { runningMs: latest.runningMs } : {}), ...(latest.timing ? { timing: latest.timing } : {}), ...(latest.execution ? { execution: latest.execution } : {}),
      ...(latest.startedAt ? { startedAt: latest.startedAt } : {}), ...(latest.finishedAt ? { doneAt: latest.finishedAt } : {}),
      ...(latest.activityId && !latest.noSession && !latest.doneBefore ? { session: `req-${latest.activityId}` } : {}),
      ...(number ? {} : { uncounted: true as const }),
      source: { list: "requirements", id: latest.activityId ?? latest.key },
    });
  }
  // Over once the build has started, and before Start when the documents are finished already.
  return section("requirements", "Requirements", rows, !snapshot.requirements);
}

/** The phases of the plan: those the documents found list before Start, otherwise the recorded plan's in its order, each with its activity. */
function planPhases({ snapshot, facts }: Reading): { rows: PhaseView[]; list: "activities" | "documents" } {
  if (snapshot.feature.state === "not_started" && snapshot.documents?.plan) {
    return { list: "documents", rows: snapshot.documents.plan.phases.map((phase): PhaseView => ({ id: phase.id, title: phase.title, file: "", finishedByPerson: false, state: phase.splitInto ? "split" : phase.closed ? "done" : "planned",
      ...(phase.splitInto ? { splitInto: phase.splitInto } : {}), ...(phase.attended ? { attended: phase.attended } : {}), ...(phase.tier ? { tier: phase.tier } : {}), ...(phase.model ? { model: phase.model } : {}), ...(phase.repositories.length ? { repositories: phase.repositories } : {}) })) };
  }
  const activities = new Map((snapshot.activities ?? []).map(row => [row.id, row]));
  const listedRows = snapshot.phases.length ? snapshot.phases : snapshot.activities ?? [];
  const rows = listedRows.filter(row => phaseRow(row) && activityKeyKind(row.id) === "phase").map(row => ({ ...row, ...activities.get(row.id) }));
  return { list: "activities", rows: rows.length ? rows : facts.plannedPhases ?? [] };
}

const TIER_WORDS: Partial<Record<TierView["value"], string>> = { demanding: "Demanding phase", standard: "Standard phase", mechanical: "Mechanical phase" };

/** The run's hold in the words of a row that would otherwise start. */
function holdLine(run: RunState): string {
  return run.runStop === "plan" ? "Waits until the phase plan is fixed" : run.runStop === "branch" ? "Waits until the feature branch is current" : run.runStop === "billing" ? "Waits for the billing decision" : run.runStop === "account" ? "Waits until Kiln can check the account" : run.runStop === "instruction" ? "Waits until the instruction Kiln lost track of is settled" : run.runStop === "storage" ? "Waits until Kiln is started again" : run.runStop ? "Waits for the run's stop to be resolved" : "Waits for you to resume";
}

const AFTER_WORDS: Partial<Record<WorkState, string>> = { needs_you: "need you", paused: "are paused", waiting: "are waiting for usage", interrupted: "are interrupted" };
/** What a phase waits for (AC-PLAN-03). Several phases it is after that stand still in the same way are named together. */
function waitsLine(reading: Reading, waits: PlanWaitView): string {
  if (waits.reason === "run_held" && (waits.hold === "pause" || waits.hold === "restart" || waits.hold === "run_stop")) return holdLine(reading.run);
  // Before the build there is no phase for the pause to come after.
  if (waits.reason === "run_held" && waits.hold === "pause_after" && reading.snapshot.requirements) return "Waits: the run pauses before then";
  if (waits.reason === "after" && waits.phases.length > 1 && !waits.part) {
    const states = new Set(waits.phases.map(id => reading.work.get(id)));
    const words = states.size === 1 ? AFTER_WORDS[[...states][0]!] : undefined;
    if (words) return `After ${phasesWord(waits.phases)}, which ${words}`;
  }
  return planWaitLine(waits);
}
function aloneTag(alone: RunsAloneView): { text: string; why?: string }[] {
  const why = alone.reason === "early_merge" ? `Merges early to ${alone.branch}` : alone.reason === "merge_in" ? `Merges in ${phasesWord(alone.phases)}` : alone.reason === "one_at_a_time" ? "Started one at a time" : "Planned as needing you there";
  return [{ text: "Runs alone", why }];
}

function phaseRowView(reading: Reading, row: PhaseView, list: "activities" | "documents", addedBy?: PhaseView): PlanRowView {
  const { facts } = reading;
  const working = reading.work.get(row.id);
  const state: PlanRowState = row.state === "split" ? "split" : row.state === "done" ? "done" : working ?? (heldByPlan(reading.snapshot, row.id) ? "planned" : row.interrupted ? "interrupted" : row.state === "needs_you" || row.state === "waiting" ? row.state : row.state === "implementing" ? "running" : "planned");
  const ahead = state === "planned";
  const early = facts.waits?.[row.id];
  const waits = ahead ? row.waits ?? early?.waits : undefined;
  const alone = state === "done" ? undefined : row.runsAlone ?? early?.runsAlone;
  const tags = [...(alone ? aloneTag(alone) : [])];
  const line = [addedBy ? `Added by the ${addedBy.kind === "test_audit" ? "test audit" : "delivery audit"}` : undefined, row.tier && TIER_WORDS[row.tier.value]].filter(one => one !== undefined).join(" · ");
  // Finished with no session of this run's or an earlier run's, and not closed by hand since the run began: it was built before Kiln.
  const before = state === "done" && facts.closedBefore?.includes(row.id) !== false && !row.doneAt && !row.details && !row.sessionStartedAt && !row.byHand && !row.skippedByWaiver && (row.model === undefined || row.model.state === "none_recorded" || row.model.state === "will_run_on");
  return {
    key: row.id, kind: state === "split" ? "split" : "phase", circle: row.id, title: row.title, state, pill: "",
    ...(before ? { doneBefore: true as const } : {}), ...(tags.length ? { tags } : {}), ...(waits ? { waits: waitsLine(reading, waits) } : {}), ...(line ? { line } : {}),
    ...(row.model ? { model: row.model } : {}), ...(row.timing ? { timing: row.timing } : {}), ...(row.sessionStartedAt ? { startedAt: row.sessionStartedAt } : {}), ...(row.doneAt ? { doneAt: row.doneAt } : {}),
    ...(row.sessionStartedAt || row.byHand || working || row.executionId ? { session: row.id } : {}), ...(row.executionId ? { execution: row.executionId } : {}), ...(state === "split" ? { uncounted: true as const } : {}), source: { list, id: row.id },
  };
}

/** The one Preflight row (AC-PLAN-01): the latest preflight, or the next one while another is due. */
function preflightRow(reading: Reading, phases: readonly PhaseView[]): PlanRowView | undefined {
  const { snapshot, run } = reading;
  const rows = (snapshot.activities ?? snapshot.phases).filter(row => row.kind === "preflight");
  // The one Kiln made last, wherever its row stands: a preflight is listed above the work it ran ahead of.
  const latest = rows.reduce<PhaseView | undefined>((last, row) => last && (last.preflight?.sequence ?? 0) > (row.preflight?.sequence ?? 0) ? last : row, undefined);
  const planned = snapshot.preflight?.planned;
  const session = latest?.sessionStartedAt || latest && reading.work.has(latest.id) ? { session: latest!.id } : {};
  const leaves = phases.filter(row => row.state !== "split");
  const place = (before: string | undefined) => {
    if (before !== undefined && leaves.some(row => row.id === before)) return `phase ${before}`;
    if (before === "planned-delivery-audit" || before === "planned-test-audit" || before !== undefined && activityKeyKind(before) === "audit") return before === "planned-delivery-audit" ? "the delivery audit" : before === "planned-test-audit" ? "the test audit" : "the audit";
    // One that would sit last comes before the first batch of test fixes not started yet (Kiln Planned Test Fix Batches, "Where the rows sit").
    if (before === "end" && (snapshot.activities ?? []).some(row => row.plannedActivity && row.fixing?.batch)) return "the next test fixes";
    if (before === "planned-pull-request" || before === "pr" || before === "end" && leaves.length > 0) return "the final pull request";
    return `phase ${(leaves.find(row => row.sessionStartedAt) ?? leaves.find(row => row.state !== "done") ?? leaves[0])?.id ?? "1"}`;
  };
  const open = latest && latest.state !== "done";
  if (planned && !open && !delivered(snapshot)) {
    const held = reading.held && (!!run.resumeKiln || snapshot.feature.state === "paused" || !!snapshot.pause.run);
    return { key: "planned-preflight", kind: "preflight", circle: "PF", title: "Preflight", state: "planned", pill: "", uncounted: true, ...(held ? { waits: "Waits for you to resume" } : {}), line: `Checks access before ${place(planned.before)}`, ...(planned.model ? { model: planned.model } : {}), ...session, ...(latest ? { source: { list: "activities" as const, id: latest.id } } : {}) };
  }
  if (!latest) return undefined;
  const state: PlanRowState = latest.state === "done" ? "done" : reading.work.get(latest.id) ?? (latest.state === "needs_you" || latest.state === "waiting" ? latest.state : latest.state === "implementing" ? "running" : "planned");
  return { key: latest.id, kind: "preflight", circle: "PF", title: "Preflight", state, pill: "", uncounted: true, line: `Checks access before ${place(latest.preflight?.before)}`, ...(latest.model ? { model: latest.model } : {}), ...(latest.timing ? { timing: latest.timing } : {}), ...(latest.sessionStartedAt ? { startedAt: latest.sessionStartedAt } : {}), ...(latest.doneAt ? { doneAt: latest.doneAt } : {}), ...session, source: { list: "activities", id: latest.id } };
}

function addedByAudit(reading: Reading, id: string): string | undefined {
  const added = reading.facts.addedBy;
  if (!added) return undefined;
  if (added[id] !== undefined) return added[id];
  // A phase an audit added and its own session split: its sub-phases stand under the same audit.
  const parent = planPhases(reading).rows.find(row => row.splitInto?.includes(id));
  return parent && addedByAudit(reading, parent.id);
}

function phasesSection(reading: Reading): PlanSection {
  const { snapshot } = reading;
  const { rows: phases, list } = planPhases(reading);
  const own = phases.filter(row => addedByAudit(reading, row.id) === undefined);
  const rows = own.map(row => phaseRowView(reading, row, list));
  const push = [...(snapshot.activities ?? []), ...snapshot.phases].find(row => row.kind === "plan_push");
  if (push) {
    const pushing = reading.work.get(push.id);
    const view: PlanRowView = { key: push.id, kind: "plan_push", circle: "P", title: push.title, state: push.state === "done" ? "done" : pushing ?? "running", pill: "", uncounted: true, ...(push.model ? { model: push.model } : {}), ...(push.timing ? { timing: push.timing } : {}), ...(push.sessionStartedAt ? { startedAt: push.sessionStartedAt, session: push.id } : {}), ...(push.executionId ? { execution: push.executionId } : {}), ...(push.doneAt ? { doneAt: push.doneAt } : {}), source: { list: "activities", id: push.id } };
    // Before the first phase it was pushed for, once their run has started; last until then.
    const at = snapshot.phases.findIndex(row => row.id === push.id);
    const after = at < 0 ? undefined : snapshot.phases.slice(at + 1).find(phaseRow);
    const before = after && rows.findIndex(row => row.key === after.id);
    if (before !== undefined && before >= 0) rows.splice(before, 0, view); else rows.push(view);
  }
  const preflight = preflightRow(reading, phases);
  const result = section("phases", "Phases", [...(preflight ? [preflight] : []), ...rows]);
  if (!phases.length) {
    const last = reading.requirements.find(row => row.reaches?.includes("requirements_finished"));
    result.line = last ? `The phases appear here once ${last.title} has run.` : "The phases appear here once the requirements are finished.";
  }
  return result;
}

const AUDIT_LINES = { delivery_audit: "Checks every criterion is built and reachable", test_audit: "Checks the tests would notice each criterion breaking" } as const;

function auditsSection(reading: Reading): PlanSection {
  const { snapshot } = reading;
  const { rows: phases, list } = planPhases(reading);
  const loops = snapshot.auditLoops;
  const activities = (snapshot.activities ?? snapshot.phases).filter(isAudit);
  const listedKinds = new Set(activities.map(row => row.kind));
  // Before the engine lists the audits (a run still in its requirements), both have their row all the same.
  const missing: PhaseView[] = delivered(snapshot) ? [] : (["delivery_audit", "test_audit"] as const).filter(kind => !listedKinds.has(kind) && !snapshot.auditHistoryUnavailable && !(kind === "delivery_audit" ? loops?.delivery.closed : loops?.test.closed))
    .map(kind => ({ id: kind === "delivery_audit" ? "planned-delivery-audit" : "planned-test-audit", kind, title: kind === "delivery_audit" ? "Delivery audit" : "Test audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, ...((kind === "delivery_audit" ? loops?.delivery.skipped : loops?.test.skipped) ? { skippedByLimit: true as const } : {}) }));
  const audits = [...activities, ...missing];
  const started = audits.filter(row => !row.plannedActivity || row.byHand);
  const ahead = audits.filter(row => row.plannedActivity && !row.byHand).sort((a, b) => Number(a.kind === "test_audit") - Number(b.kind === "test_audit"));
  // A skipped delivery audit keeps its place before the test audit, also once that has started.
  const skippedAt = ahead.findIndex(row => row.skippedByLimit && row.kind === "delivery_audit");
  const before = started.findIndex(row => row.kind === "test_audit");
  if (skippedAt >= 0 && before >= 0) started.splice(before, 0, ...ahead.splice(skippedAt, 1));
  const rows: PlanRowView[] = [];
  const added = (key: string) => phases.filter(row => addedByAudit(reading, row.id) === key);
  const open: PhaseView[] = [];
  const limitOf = (kind: "delivery_audit" | "test_audit") => kind === "delivery_audit" ? loops?.delivery : loops?.test;
  for (const row of [...started, ...ahead]) {
    const kind = row.kind as "delivery_audit" | "test_audit";
    const phasesAdded = row.plannedActivity ? [] : added(row.id).filter(one => one.state !== "split");
    const skipped = !!row.skippedByLimit;
    const working = reading.work.get(row.id);
    const state: PlanRowState = skipped ? "skipped" : row.state === "done" ? "done" : working ?? (heldByPlan(reading.snapshot, row.id) ? "planned" : row.state === "needs_you" || row.state === "waiting" ? row.state : row.state === "implementing" ? "running" : "planned");
    const limit = limitOf(kind);
    const number = row.loops?.at(-1)?.number ?? (row.plannedActivity && !row.fixing && !skipped && limit && limit.used > 0 ? limit.used + 1 : undefined);
    const most = row.loops?.at(-1)?.limit ?? limit?.limit;
    const upTo = most ? ` · up to ${most} ${most === 1 ? "loop" : "loops"}` : "";
    const waiting = row.plannedActivity && open.length ? open.splice(0) : [];
    const line = row.fixing ? row.file : skipped ? undefined
      : phasesAdded.length ? `Found work not fully built and added ${phasesAdded.length} ${phasesAdded.length === 1 ? "phase" : "phases"}`
        : waiting.length ? `After ${phasesWord(waiting.map(one => one.id))}${upTo}` : state === "done" && row.file ? row.file : `${AUDIT_LINES[kind]}${upTo}`;
    rows.push({ key: row.id, kind, circle: row.fixing ? "FT" : kind === "delivery_audit" ? "DA" : "TA", title: number !== undefined && !row.fixing ? `${row.title}, loop ${number}` : row.title, state, pill: "", ...(line ? { line } : {}),
      ...(row.model && !skipped ? { model: row.model } : {}), ...(row.timing ? { timing: row.timing } : {}), ...(row.sessionStartedAt ? { startedAt: row.sessionStartedAt } : {}), ...(row.doneAt ? { doneAt: row.doneAt } : {}), ...(row.sessionStartedAt || row.byHand || working ? { session: row.id } : {}), source: { list: "activities", id: row.id } });
    if (row.plannedActivity) continue;
    for (const phase of added(row.id)) if (phase.state !== "split") rows.push(phaseRowView(reading, phase, list, row));
    open.push(...phasesAdded.filter(one => one.state !== "done"));
  }
  return section("audits", "Audits", rows, rows.every(row => row.state === "done" || row.state === "skipped") && (rows.some(row => row.state === "done") || delivered(snapshot)));
}

/** Where a pull request goes, as the merge row says it: "#118 into develop in acme-shop". */
const pullTarget = (snapshot: Snapshot) => (snapshot.pullRequests ?? []).map(pull => ({ ...pull, order: snapshot.afterDelivery?.pullRequests.find(one => one.repository === pull.repository && one.number === pull.number)?.order?.position ?? 0 })).sort((a, b) => a.order - b.order);

function mergeSection(reading: Reading): PlanSection {
  const { snapshot, run } = reading;
  const activities = snapshot.activities ?? [];
  const pull = activities.find(row => row.kind === "final_delivery") ?? snapshot.phases.find(row => row.kind === "final_delivery" || row.id === "pr");
  // An earlier finish's merge is no part of the present one's.
  const isMerge = (row: PhaseView) => row.kind === "merge" && !row.earlierFinish;
  const merge = activities.find(isMerge) ?? snapshot.phases.find(isMerge);
  const pulls = pullTarget(snapshot);
  const work = run.work.find(item => item.kind === "merge" || item.kind === "pull_request");
  const complete = delivered(snapshot);
  // A pull request can wait beside a push of the plan, which is then the only work in progress.
  const waits = complete && pullRequestsWait(snapshot);
  const merged = complete && !waits && !run.work.some(item => item.kind === "merge");
  const auto = mergesByItself(snapshot);
  const state: PlanRowState = merged ? "done" : mergeHeldByExit(snapshot) ? "planned" : work ? work.kind === "merge" && work.state === "running" ? "merging" : work.state : !waits ? "planned" : auto ? finishedRunWaits(snapshot) ? "planned" : "merging" : "needs_you";
  const base = snapshot.settings.baseBranch;
  const unconfirmed = unconfirmedPull(snapshot);
  const line = unconfirmed ? "None confirmed, and you went on without one" : pulls.length > 1 ? capital(pulls.map(one => `#${one.number} into ${one.base} in ${one.label ?? one.repository}`).join(", then "))
    : pulls.length ? `Into ${pulls[0]!.base} · #${pulls[0]!.number}` : complete ? `Into ${listed(landedIn(reading))}` : `Into ${base} · ${auto ? "Kiln opens it, then merges it by itself" : "Kiln opens it, then waits for you to press Merge"}`;
  const shown = merge ?? pull;
  const startedAt = pull?.sessionStartedAt ?? merge?.sessionStartedAt;
  const session = [merge, pull].find(row => row?.sessionStartedAt || row && reading.work.has(row.id));
  const row: PlanRowView = { key: "merge", kind: "merge", circle: "PR", title: pulls.length > 1 ? "Final pull requests" : complete && !pulls.length && !unconfirmed ? "Already merged" : "Final pull request", state, pill: "", line,
    ...((!pulls.length || snapshot.feature.workingAgain && state === "planned") && !auto && !complete ? { tags: [{ text: "Waits for you" }] } : {}),
    ...(shown?.model ? { model: shown.model } : {}), ...(startedAt ? { startedAt } : {}), ...(shown?.timing && state !== "done" ? { timing: shown.timing } : {}), ...(merged && reading.facts.sectionMs?.merge !== undefined ? { runningMs: reading.facts.sectionMs.merge } : {}), ...(session ? { session: session.id } : {}),
    ...(pull?.waivedChecks || pull?.warnings?.length ? { waived: { ...(pull.waivedChecks ? { waivedChecks: pull.waivedChecks } : {}), ...(pull.warnings?.length ? { warnings: pull.warnings } : {}) } } : {}),
    ...(shown ? { source: { list: "activities" as const, id: shown.id } } : {}) };
  // An earlier finish's merge keeps its session, opened from a row of its own (AC-SESSION-01).
  const earlier = [...activities, ...snapshot.phases].find(one => one.earlierFinish);
  const before: PlanRowView[] = earlier ? [{ key: "earlier-merge", kind: "merge", circle: "PR", title: "Earlier merge", state: "done", pill: "", line: capital(earlier.file.split(" · ").at(-1)!),
    ...(earlier.model ? { model: earlier.model } : {}), ...(earlier.sessionStartedAt ? { startedAt: earlier.sessionStartedAt, session: earlier.id } : {}), ...(earlier.timing ? { runningMs: earlier.timing.runningMs } : {}),
    source: { list: "activities", id: earlier.id } }] : [];
  return section("merge", "Merge", [...before, row]);
}

/**
 * Next, on the one row Kiln would start next (AC-PLAN-03): none while anything holds the run or while
 * everything in progress needs the person. Among the phases it is only one the schedule would start.
 */
function markNext(reading: Reading, sections: PlanSection[]): void {
  const { snapshot, run } = reading;
  const row = nextRow(reading, sections);
  if (!row) return;
  if (reading.held || run.state === "merged" || run.state === "folder_missing" || run.state === "setting_up") return;
  if (run.work.length && run.work.every(item => item.state === "needs_you" || item.state === "paused" || item.state === "interrupted")) return;
  // A preflight that stands still holds every phase, whatever waits for usage beside it.
  if (row.kind !== "preflight" && run.work.some(item => item.kind === "preflight" && ["needs_you", "paused", "interrupted"].includes(item.state))) return;
  // While a review Kiln stops at is made or its feedback worked in, what follows waits for the person.
  const at = snapshot.requirements?.atReview;
  const reviewing = at ? snapshot.requirements!.returnsToReview : run.work.some(item => {
    const kind = item.kind === "review" ? reviewOf(stageRow(snapshot, item.key)) : undefined;
    return kind === "final" || kind === "early" && stopsAtEarlyReview(snapshot);
  });
  // The review itself is next while what makes it ready again waits for a session.
  const itself = at !== undefined && row.kind === "review" && row.key === stageKeyOf(reading.requirements.findLast(one => reviewOf(one) === at) ?? { key: "" } as RequirementsRow);
  if (!reviewing || itself) row.state = "next";
}

/** The first row, in the plan's order, that hasn't started, marked Next already or not, and that the schedule would start: what the run goes on with. */
function nextRow(reading: Reading, sections: readonly PlanSection[], passPreflight = false): PlanRowView | undefined {
  const parallel = reading.snapshot.settings.phasesRun?.choice === "in_parallel";
  for (const one of sections) {
    let waiting = false;
    for (const row of one.rows) {
      if (row.state !== "planned" && row.state !== "next" || row.kind === "preflight" && passPreflight) continue;
      // Nothing after a phase that waits for another starts before it, as the audit after the phases an earlier one added.
      if (row.kind !== "phase" && waiting) return undefined;
      if (row.kind !== "phase" || !parallel) return row;
      const waits = phaseWait(reading, row.key);
      if (waits === undefined || waits.reason === "no_place" || waits.reason === "run_held" || waits.reason === "after_preflight") return row;
      waiting = true;
    }
    // A later part starts only once every phase of this one has: with one still waiting for another, nothing is next.
    if (one.rows.some(row => row.kind === "phase" && row.state === "planned")) return undefined;
  }
  return undefined;
}
/** The next work, as its card and the marker that leads to it name it: a preflight that a pause or a restart would run first is passed over. */
const nextUp = (reading: Reading, sections: readonly PlanSection[]) => nextRow(reading, sections, reading.snapshot.feature.state === "paused" || reading.snapshot.pause.active || !!reading.run.resumeKiln);
function phaseWait(reading: Reading, id: string): PlanWaitView | undefined {
  return planPhases(reading).rows.find(row => row.id === id)?.waits ?? reading.facts.waits?.[id]?.waits;
}

/** What a part that is over says: **Done before Kiln** only when everything it holds was finished before the run and no session of Kiln's ran in it. A preflight builds nothing, so one that ran makes no phase Kiln's. */
function doneWords({ snapshot, facts }: Reading, one: PlanSection): "Done" | "Done before Kiln" {
  const over = counted(one.rows).filter(row => row.state === "done");
  // An audit counted from work done by hand was run before Start, or before the person accepted the new phases.
  const byHand = (row: PlanRowView) => !!snapshot.activities?.find(activity => activity.id === row.key)?.byHand;
  return (one.key === "phases" || facts.sectionMs?.[one.key] === undefined) && over.length > 0 && over.every(row => row.doneBefore || byHand(row)) ? "Done before Kiln" : "Done";
}
/** The running time of a part that is over, unless it was over before Kiln. */
const timeOf = (reading: Reading, one: PlanSection): number | undefined => doneWords(reading, one) === "Done" ? reading.facts.sectionMs?.[one.key] : undefined;

/** A section's right-hand side: its count, and its time once it is over or where its work stands. */
function standingOf(reading: Reading, one: PlanSection, all: readonly PlanSection[]): Pick<PlanSection, "count" | "standing" | "runningMs"> {
  const { run } = reading;
  const pieces = counted(one.rows);
  const done = pieces.filter(row => row.state === "done").length;
  const time = () => { const runningMs = timeOf(reading, one); return runningMs === undefined ? { standing: doneWords(reading, one) } : { runningMs }; };
  const inWork = one.rows.filter(row => isWork(row.state));
  const named = inWork.length ? { standing: workStanding(reading, inWork) } : undefined;
  const resumes = run.paused || run.resumeKiln ? nextRow(reading, all, true) : undefined;
  const heldHere = !named && resumes && one.rows.includes(resumes) ? { standing: `${rowName(resumes)} waiting for you` } : undefined;
  const notStarted = !named && !heldHere && !done ? { standing: "Not started" } : {};
  switch (one.key) {
    case "requirements": {
      const known = planKnown(reading);
      const single = one.rows.length === 1 && one.rows[0]!.kind === "requirements";
      const count = single ? {} : known ? { count: `${done} of ${pieces.length} stages done` } : done ? { count: `${done} ${done === 1 ? "stage" : "stages"} done` } : {};
      if (one.done) return { ...count, ...time() };
      return { ...count, ...(run.work.some(item => (item.kind === "feedback" || item.kind === "refresh") && item.state === "running") ? { standing: "Working your feedback in" } : run.work.some(item => item.kind === "review" && item.state === "needs_you") ? { standing: "Waiting for you" } : named ?? heldHere ?? notStarted) };
    }
    case "phases":
      if (!pieces.length) return named ?? {};
      return { count: `${done} of ${pieces.length} done`, ...(one.done && !named ? time() : named ?? heldHere ?? notStarted) };
    case "audits": {
      const audits = pieces.filter(row => row.kind !== "phase");
      const kinds = auditKinds(one.rows);
      const added = pieces.filter(row => row.kind === "phase").length;
      if (!kinds.length) return audits.length ? { standing: "Skipped" } : {};
      const over = kinds.filter(kind => kind.done).length;
      const begun = audits.some(row => row.state !== "planned" && row.state !== "next" && row.state !== "skipped");
      return { count: begun ? `${over} of ${kinds.length} done${added ? ` · ${added} ${added === 1 ? "phase" : "phases"} added` : ""}` : `${kinds.length} planned`, ...(one.done ? time() : named ?? heldHere ?? (begun ? {} : { standing: "After the last phase" })) };
    }
    case "merge": {
      const row = one.rows.find(one => one.key === "merge")!;
      if (one.done) return time();
      if (row.state === "needs_you") return { standing: "Waiting for you" };
      if (row.state === "merging") return { standing: "Merging" };
      if (isWork(row.state)) return { standing: run.work.some(item => item.kind === "pull_request" && item.state === "running") ? "Opening the pull request" : PILLS[row.state] };
      if (delivered(reading.snapshot)) return { standing: "Not started" };
      return heldHere ?? { standing: auditKinds(all.find(section => section.key === "audits")!.rows).length ? "After the audits" : "After the last phase" };
    }
  }
}

/** Where each kind of audit that isn't skipped stands: over once its rows are done and every phase it added is built. */
function auditKinds(rows: readonly PlanRowView[]): { kind: "delivery_audit" | "test_audit"; done: boolean; begun: boolean }[] {
  const kinds: { kind: "delivery_audit" | "test_audit"; done: boolean; begun: boolean }[] = [];
  for (const kind of ["delivery_audit", "test_audit"] as const) {
    const own: PlanRowView[] = [];
    let owner: PlanRowKind | undefined;
    for (const row of rows) {
      if (row.kind !== "phase") owner = row.kind;
      if (owner === kind && row.state !== "skipped") own.push(row);
    }
    if (own.length) kinds.push({ kind, done: own.every(row => row.state === "done"), begun: own.some(row => row.state !== "planned" && row.state !== "next") });
  }
  return kinds;
}

const rowName = (row: PlanRowView) => row.kind === "phase" ? `Phase ${row.key}` : row.kind === "stage" || row.kind === "review" ? /^R\d/.test(row.circle) ? `Stage ${row.circle.slice(1)}` : row.title : row.title;
/** "Phases 3 and 4 running", "Phase 3 waiting for you", or several states as "Phases 3 and 6 in progress". */
function workStanding(reading: Reading, rows: readonly PlanRowView[]): string {
  const states = new Set(rows.map(row => row.state as WorkState | "merging"));
  // While the run waits for Resume Kiln, a phase that waits for usage waits for the person too.
  const waits = reading.run.resumeKiln && !states.has("running") && !states.has("pausing");
  const words = waits ? "waiting for you" : states.size === 1 ? STANDING[[...states][0]!] : "in progress";
  const ids = rows.filter(row => row.kind === "phase").map(row => row.key);
  if (ids.length === rows.length) return `${capital(phasesWord(ids))} ${words}`;
  if (rows.length === 1) return `${rowName(rows[0]!)} ${states.has("needs_you") && (rows[0]!.kind === "stage" || rows[0]!.kind === "review") ? "needs you" : words}`;
  return `${listed([...rows.filter(row => row.kind !== "phase").map((row, i) => i ? row.title.toLowerCase() : row.title), ...(ids.length ? [phasesWord(ids)] : [])])} ${words}`;
}

/** Whether the list of stages is known: a plan read for this method, or rows a record kept. */
function planKnown(reading: Reading): boolean {
  const { requirements } = reading.snapshot;
  return requirements ? requirements.plan.readAt !== undefined : reading.requirements.some(row => row.key !== "requirements" && row.key !== "kiln:next");
}

function countOf(reading: Reading, sections: readonly PlanSection[]): Pick<PlanView, "count"> {
  const phases = sections.flatMap(one => one.rows).filter(row => row.kind === "phase");
  if (phases.length) return { count: `${phases.filter(row => row.state === "done").length} of ${phases.length} phases` };
  const stages = counted(sections[0]!.rows).filter(row => row.kind !== "requirements");
  return stages.length && planKnown(reading) ? { count: `${stages.filter(row => row.state === "done").length} of ${stages.length} stages` } : {};
}

// ---- The bar --------------------------------------------------------------------------------

const piece = (state: PlanRowState): number => state === "done" ? 1 : isWork(state) ? 0.5 : 0;
const REQUIREMENT_MILESTONES = ["prd_refined", "design_ready", "requirements_finished"];

function partFills(reading: Reading, sections: readonly PlanSection[]): [number, number, number, number] {
  const { snapshot, facts, run } = reading;
  const [requirements, phases, audits, merge] = sections as [PlanSection, PlanSection, PlanSection, PlanSection];
  const share = (sums: number[]) => sums.reduce((sum, one) => sum + one, 0) / sums.length;
  const stages = counted(requirements.rows);
  const first = requirements.done ? 1 : planKnown(reading) ? stages.length ? share(stages.map(row => piece(row.state))) : 0
    : REQUIREMENT_MILESTONES.filter(name => facts.milestones?.includes(name)).length / REQUIREMENT_MILESTONES.length;
  const built = counted(phases.rows);
  const second = built.length ? share(built.map(row => piece(row.state))) : buildStarted(snapshot) && planPhases(reading).rows.length ? first : 0;
  const kinds = auditKinds(audits.rows);
  const third = kinds.length ? share(kinds.map(kind => kind.done ? 1 : kind.begun ? 0.5 : 0)) : second === 1 ? 1 : 0;
  const opened = delivered(snapshot) ? 1 : run.work.some(item => item.kind === "pull_request") ? 0.5 : 0;
  const mergedPiece = merge.done ? 1 : delivered(snapshot) ? 0.5 : 0;
  return [first, second, third, merge.done ? 1 : (opened + mergedPiece) / 2];
}

function journeyOf(reading: Reading, sections: readonly PlanSection[]): JourneyView {
  const fills = partFills(reading, sections);
  // Rounded so that adding thirds never leaves a finished bar a hair short.
  const now = Math.round(fills.reduce((sum, one) => sum + one, 0) / fills.length * 1e6) / 1e6;
  return { parts: partsOf(reading, sections), fill: Math.max(now, reading.facts.furthest ?? 0), marker: markerOf(reading, sections) };
}

function partsOf(reading: Reading, sections: readonly PlanSection[]): JourneyPart[] {
  const { snapshot } = reading;
  const [requirements, phases, audits, merge] = sections as [PlanSection, PlanSection, PlanSection, PlanSection];
  const over = (one: PlanSection): JourneyPart => { const runningMs = timeOf(reading, one); return { key: one.key, title: one.title, done: true, words: doneWords(reading, one), ...(runningMs === undefined ? {} : { runningMs }) }; };
  const part = (one: PlanSection, words: string): JourneyPart => ({ key: one.key, title: one.title, words, done: false });
  const stages = counted(requirements.rows);
  const stagesDone = stages.filter(row => row.state === "done").length;
  // A first session that started before the plan was read has begun the stages too, except where it still has to find which ones are over.
  const finding = snapshot.requirements !== undefined && requirementsBegun(snapshot.requirements);
  const begun = requirements.rows.some(row => !(row.kind === "next_stage" && finding) && row.state !== "planned" && row.state !== "next");
  const requirementsWords = planKnown(reading) ? begun ? `${stagesDone} of ${stages.length} done` : `${stages.length} ${stages.length === 1 ? "stage" : "stages"}`
    : stagesDone ? `${stagesDone} done` : snapshot.requirements?.plan.status === "reading" ? "Reading the plan" : "Plan not read yet";
  const pieces = counted(phases.rows);
  const phasesBegun = snapshot.feature.state !== "not_started" && buildStarted(snapshot);
  const phasesWords = !pieces.length ? "Planned at the end of requirements" : phasesBegun ? `${pieces.filter(row => row.state === "done").length} of ${pieces.length} done` : `${pieces.length} planned`;
  // A part over in every piece stays over while a preflight or the push of the plan, which are no pieces, is still to run or runs.
  return [requirements.done ? over(requirements) : part(requirements, requirementsWords), phases.done ? over(phases) : part(phases, phasesWords),
    auditKinds(audits.rows).length && audits.done ? over(audits) : part(audits, auditsWords(audits)), merge.done ? over(merge) : part(merge, mergesByItself(snapshot) ? "Merges by itself" : "Final pull request")];
}

function auditsWords(audits: PlanSection): string {
  const kinds = auditKinds(audits.rows);
  if (!kinds.length) return "Skipped";
  const names = { delivery_audit: "delivery audit", test_audit: "test audit" };
  if (!kinds.some(kind => kind.begun)) return capital(kinds.map(kind => names[kind.kind]).join(", then "));
  const working = audits.rows.find(row => row.kind !== "phase" && isWork(row.state));
  if (working) return working.title;
  // What an audit added is being built until every one of its phases is.
  let owner: PlanRowView | undefined;
  const groups = new Map<PlanRowView, PlanRowView[]>();
  for (const row of audits.rows) if (row.kind !== "phase") owner = row; else if (owner) groups.set(owner, [...groups.get(owner) ?? [], row]);
  const building = [...groups.values()].findLast(rows => rows.some(row => row.state !== "done"));
  if (building) return `Building ${building.length} ${building.length === 1 ? "phase" : "phases"} the audit added`;
  const next = audits.rows.find(row => row.state === "planned" || row.state === "next");
  return next ? next.title : capital(kinds.map(kind => names[kind.kind]).join(", then "));
}

const STOP_WORDS = { plan: "the phase plan needs fixing", branch: "the feature branch isn't current", billing: "billing needs a decision", account: "your Claude Code account couldn’t be checked", instruction: "Kiln lost track of an instruction", storage: "Kiln can’t save this run", other: "the run is stopped" } as const;
const MARKER_LEAD: Record<WorkState, string> = { needs_you: "Needs you", interrupted: "Ready to resume", running: "Now", pausing: "Pausing", paused: "Paused", waiting: "Waiting for usage", unconfirmed: CHECKING_SESSION };

/** Which pull request a merge is on: "#118", "#118, the second of 2". */
function mergeSubject(snapshot: Snapshot): string {
  const pulls = pullTarget(snapshot);
  if (pulls.length < 2) return pullNumbers(pulls.map(pull => pull.number));
  const read = snapshot.afterDelivery?.pullRequests ?? [];
  const at = pulls.findIndex(pull => !read.some(one => one.repository === pull.repository && one.number === pull.number && one.state === "merged"));
  const ordinal = ["first", "second", "third", "fourth", "fifth"][at] ?? `number ${at + 1}`;
  return at < 0 ? pullNumbers(pulls.map(pull => pull.number)) : `#${pulls[at]!.number}, the ${ordinal} of ${pulls.length}`;
}

/** Work as the marker names it: a running stage by its title, everything else as the header does. */
function markerNames(reading: Reading, items: readonly WorkItem[]): string {
  const { snapshot, run } = reading;
  if (items.length === 1) {
    const item = items[0]!;
    if (item.kind === "stage" && item.state === "running") return workTitle(snapshot, item);
    if (item.kind === "review" && item.state !== "running" && !reviewWaits(snapshot, item)) return workName(snapshot, item);
    if (item.kind === "review") return item.state === "running" ? workTitle(snapshot, item) : `your ${snapshot.requirements?.atReview ?? snapshot.requirements?.review?.kind ?? reviewOf(stageRow(snapshot, item.key)) ?? "stakeholder"} review`;
    if (item.kind === "feedback" || item.kind === "refresh") return item.state === "running" ? refreshWords(snapshot, item) : workName(snapshot, item);
    if (item.kind === "merge") {
      if (item.state === "needs_you" && snapshot.afterDelivery?.merge === undefined || item.state === "needs_you" && snapshot.afterDelivery?.merge?.state === "done") { const wait = waitingPulls(snapshot); return `${wait.closed ? "reopen" : "merge"} ${pullNumbers(wait.numbers)}`; }
      return `merging ${mergeSubject(snapshot)}`;
    }
    if (item.kind === "pull_request") return run.state === "running" ? "opening the pull request" : "the pull request";
  }
  return workNames(snapshot, items);
}
function markerOf(reading: Reading, sections: readonly PlanSection[]): JourneyMarker {
  const { snapshot, run } = reading;
  const target = (): JourneyMarker["target"] => {
    if (run.runStop || run.resumeKiln && run.state === "interrupted") return { place: "stop" };
    const first = run.named[0];
    // The next work's card goes by its row's key, as every card does.
    if (!first) return { place: "work", key: nextUp(reading, sections)?.key ?? "next" };
    return first.kind === "checking" || first.kind === "preparing" ? { place: "offer" } : { place: "work", key: first.key };
  };
  if (run.state === "not_started") return { ...readyWords(reading, sections), state: run.state, target: { place: "start" } };
  if (run.state === "setting_up") return { words: "Now · setting up the worktree", lastKnown: "Last known: setting up the worktree", state: run.state, target: { place: "start" } };
  if (run.state === "folder_missing") return { words: "Needs you · folder missing", state: run.state, target: { place: "stop" } };
  if (run.state === "merged") {
    if (unconfirmedPull(snapshot)) return { words: "Finished · no confirmed pull request", state: run.state, target: { place: "work", key: "merge" } };
    const pulls = pullTarget(snapshot);
    const base = pulls[0]?.base ?? listed(landedIn(reading));
    return { words: pulls.length ? `Merged · ${pulls.length > 1 ? `${pullNumbers(pulls.map(pull => pull.number))} are merged` : `#${pulls[0]!.number} is in ${base}`}` : `Merged · the work is in ${base}`, state: run.state, target: { place: "work", key: "merge" } };
  }
  if (run.runStop) return { words: `${run.runStop === "account" ? "Waiting" : "Needs you"} · ${STOP_WORDS[run.runStop]}`, state: run.state, target: target() };
  if (run.state === "nothing_in_progress") {
    if (mergeHeldByExit(snapshot)) return { words: `Next · merging ${mergeSubject(snapshot)}`, lastKnown: `Last known: next, merging ${mergeSubject(snapshot)}`, state: run.state, target: { place: "work", key: "merge" } };
    const next = nextRow(reading, sections, run.paused);
    const name = next ? lowerName(next) : "the next step";
    return run.paused ? { words: `Paused · before ${name}`, state: run.state, target: target() } : { words: `Next · ${name}`, lastKnown: `Last known: next, ${name}`, state: run.state, target: target() };
  }
  const state = run.state;
  const names = markerNames(reading, run.named);
  const again = /^(working|refreshing|merging|opening|pushing|checking|preparing)/.test(names);
  return { words: `${MARKER_LEAD[state]} · ${names}`, ...(MOVES.has(state) ? { lastKnown: `Last known: ${state === "running" ? again ? names : `running ${names}` : `${STANDING[state]} · ${names}`}` } : {}), state, target: target() };
}

const lowerName = (row: PlanRowView) => row.kind === "phase" ? `phase ${row.key}` : row.title.charAt(0).toLowerCase() + row.title.slice(1);

/** What is ready to start, or what holds the start. */
function readyWords(reading: Reading, sections: readonly PlanSection[]): { words: string } {
  const { snapshot } = reading;
  const why = startHeldBy(snapshot);
  if (why) return { words: `Not ready · ${why}` };
  if (snapshot.requirements) return { words: "Ready to start · the requirements" };
  const left = [...sections[1]!.rows].filter(row => row.kind === "phase" && row.state !== "done").length;
  return { words: `Ready to build · ${left ? `${left} ${left === 1 ? "phase" : "phases"}` : "every phase is built"}` };
}

/** The first thing that holds Start, in a few words; the start card says the rest. */
export function startHeldBy(snapshot: Snapshot): string | undefined {
  const { documents, settings, requirements } = snapshot;
  const failed = documents?.checks.filter(check => !check.passed && !check.locate) ?? [];
  if (failed.length) {
    const uncommitted = failed.find(check => /commit/i.test(check.name));
    if (uncommitted) { const count = /\b(\d+)\b/.exec(uncommitted.name)?.[1]; return count ? `${count} ${count === "1" ? "document" : "documents"} to commit` : "documents to commit"; }
    return failed.length === 1 ? "a check to settle" : `${failed.length} checks to settle`;
  }
  if (documents?.checksFailed) return "a check to settle";
  const asking = snapshot.repositories.filter(row => row.question).length;
  if (asking) return `${asking} ${asking === 1 ? "repository" : "repositories"} to choose`;
  const checks = settings.startCheckFailures?.length;
  if (checks) return checks === 1 ? "a check to settle" : `${checks} checks to settle`;
  if (settings.startBlockedBy) return "a repository to choose";
  if (requirements && settings.fieldErrors.featureBranch) return "a branch to choose";
  if (Object.values(settings.fieldErrors).some(Boolean) || snapshot.repositories.some(row => row.fieldErrors.baseBranch)) return "a setting to correct";
  if (settings.models.problem) return "an agent to set up";
  if (settings.models.spendingHold) return "billing to settle";
  return snapshot.start?.holds.some(hold => !hold.waiting) ? "something to settle" : undefined;
}

// ---- The header line ------------------------------------------------------------------------

function headerLine(reading: Reading, sections: readonly PlanSection[]): RunHeaderView {
  const { snapshot, run } = reading;
  // A run held by its home screen's Exit after the current step says so in place of the step it would start next (Kiln Home Status and Navigation, "Its header").
  if (snapshot.exit?.heldForHome && (run.state === "running" || run.state === "nothing_in_progress" && !run.paused)) return { state: run.state, words: runWords(snapshot).label, moves: true, beside: { value: "The home screen is exiting after the current step; Keep Kiln open there carries on" } };
  const words = runWords(snapshot).label;
  const beside = besideOf(reading, sections);
  return { state: run.state, words, moves: MOVES.has(run.state) && !run.paused, ...(beside ? { beside } : {}) };
}

function besideOf(reading: Reading, sections: readonly PlanSection[]): RunHeaderView["beside"] {
  const { snapshot, run } = reading;
  if (run.state === "folder_missing") return undefined;
  if (run.state === "not_started" || run.state === "setting_up") return { label: "Starting from", value: startsFrom(snapshot, sections) };
  if (run.state === "merged") return unconfirmedPull(snapshot) ? { value: "Without a confirmed pull request" } : mergedInto(reading);
  const waiting = waitingFor(reading);
  if (waiting) return { label: "Waiting for you", value: waiting };
  const stop = stopBeforePause(reading, sections) ?? chosenPause(reading) ?? nextStop(reading, sections);
  if (stop) return stop;
  if (!prOpened(reading)) {
    const next = nextRow(reading, sections, true);
    if (next) return { label: "Next", value: capital(lowerName(next)) };
  }
  // A pull request that waits beside a push of the plan is still the person's to merge or reopen.
  return delivered(snapshot) && !run.work.some(item => item.kind === "merge") && pullRequestsWait(snapshot) && !mergesByItself(snapshot) ? { label: "Waiting for you", value: mergeNeeded(snapshot) } : { value: "Nothing needed from you" };
}

/** What a waiting pull request needs of the person: "Merge #42 and #118". */
function mergeNeeded(snapshot: Snapshot): string {
  const { closed, numbers } = waitingPulls(snapshot);
  return `${closed ? "Reopen" : "Merge"} ${pullNumbers(numbers)}`;
}

/** What the run starts from, as the person handed it over. */
function startsFrom(snapshot: Snapshot, sections: readonly PlanSection[]): string {
  const { requirements } = snapshot;
  if (requirements) {
    if (requirementsBegun(requirements)) return "Requirements already begun";
    if (requirements.origin.kind === "planned_prd") return "A PRD planned in its initiative";
    const count = requirements.origin.files.length;
    return `Source material${count ? `, ${count} ${count === 1 ? "file" : "files"}` : ""}`;
  }
  const phases = sections[1]!.rows.filter(row => row.kind === "phase");
  const built = phases.filter(row => row.state === "done").length;
  return `Finished documents${phases.length ? built ? `, ${built} of ${phases.length} phases built` : `, ${phases.length} ${phases.length === 1 ? "phase" : "phases"} planned` : ""}`;
}

/** The branches the work went into: by the final pull requests, by a branch already merged, and by early merges alone. */
function landedIn({ snapshot, facts }: Reading): string[] {
  const bases = [...new Set([...pullTarget(snapshot), ...(snapshot.mergedBranches ?? [])].map(one => one.base).concat(facts.earlyBases ?? []))];
  return bases.length ? bases : [snapshot.settings.baseBranch];
}

function mergedInto(reading: Reading): NonNullable<RunHeaderView["beside"]> {
  const { snapshot } = reading;
  const pulls = pullTarget(snapshot);
  const value = `Into ${listed(landedIn(reading))}`;
  const times = (snapshot.afterDelivery?.pullRequests ?? []).flatMap(one => one.mergedAt ?? []);
  const at = pulls.length ? times.sort().at(-1) ?? snapshot.afterDelivery?.merge?.doneAt : undefined;
  return { value, ...(at ? { at } : {}) };
}

/** What Kiln is waiting for the person to do, the first thing first. */
function waitingFor(reading: Reading): string | undefined {
  const { snapshot, run } = reading;
  if (run.runStop) return { plan: "Fix the phase plan", branch: "Bring the feature branch up to date", billing: "Decide how to go on with billing", account: ACCOUNT_CHECK, instruction: "Settle the instruction Kiln lost track of", storage: "Start Kiln again", other: "Resolve what stopped the run" }[run.runStop];
  const stopped = run.work.filter(item => item.state === "needs_you" && !accountUnread(snapshot, item));
  if (stopped.length) return neededFor(reading, stopped);
  if (snapshot.restartReviewCheckFailed) return "Check the run again";
  if (run.resumeKiln) return "Resume Kiln";
  if (snapshot.feature.state === "paused" || snapshot.pause.run && run.state === "paused") return "Resume the run";
  const held = run.work.filter(item => item.state === "paused");
  // A phase the run's pause has already stopped is resumed once the others are too.
  if (held.length && snapshot.pause.run?.phase !== "pausing") return held.length === run.work.length ? "Resume the run" : `Resume ${workNames(snapshot, held)}`;
  return run.work.some(item => item.state === "needs_you" && accountUnread(snapshot, item)) ? ACCOUNT_CHECK : undefined;
}

const ACCOUNT_CHECK = "Nothing yet: Kiln keeps checking your Claude Code account";
/** Whether work stands still only until Kiln, which tries again by itself, can read the account. */
const accountUnread = (snapshot: Snapshot, item: WorkItem) => { const stop = stopAt(snapshot, item); return stop?.kind === "billing" && !!stop.accountCheckFailed; };

function neededFor(reading: Reading, stopped: readonly WorkItem[]): string {
  const { snapshot } = reading;
  const item = stopped[0]!;
  if (reviewWaits(snapshot, item)) return `Your ${snapshot.requirements?.atReview ?? snapshot.requirements?.review?.kind ?? reviewOf(stageRow(snapshot, item.key)) ?? "final"} stakeholder review`;
  if (snapshot.requirements?.beforePrd) return `${snapshot.requirements.beforePrd.title}, which comes before the PRD`;
  if (item.kind === "preparing") return "Retry preparation";
  if (item.kind === "merge" && (snapshot.afterDelivery?.merge === undefined || snapshot.afterDelivery.merge.state === "done")) return mergeNeeded(snapshot);
  const asked = stopped.filter(one => stopAt(snapshot, one)?.question !== undefined);
  if (asked.includes(item)) return `${asked.length > 1 ? "Questions" : "A question"} from ${workNames(snapshot, asked)}`;
  if (stopAt(snapshot, item)?.checks.some(check => check.name === HOLD_CHECK && !check.passed)) return "Resolve what stopped the run";
  const hows = new Set(stopped.map(one => endedHow(snapshot, one)));
  const names = stopped.filter(one => endedHow(snapshot, one) === endedHow(snapshot, item));
  return `${capital(workNames(snapshot, hows.size === 1 ? stopped : names))}, which ${endedHow(snapshot, item)}`;
}

const stopAt = (snapshot: Snapshot, item: WorkItem) => piecesInProgress(snapshot).find(one => one.phaseId === item.key)?.needsYou ?? (snapshot.needsYou?.phaseId === item.key ? snapshot.needsYou : undefined);

/** How stopped work came to need the person. */
function endedHow(snapshot: Snapshot, item: WorkItem): string {
  const stop = stopAt(snapshot, item);
  if (!stop) return "ended early";
  if (stop.kind === "billing") return "needs a billing decision";
  if (stop.attended !== undefined) return "needs you there";
  if (stop.kind === "loop_limit") return "stopped at a loop limit";
  if (stop.kind === "preflight") return "found something for you";
  if (stop.bookkeeping) return "is done, with Kiln's record of it out of date";
  if (stop.ownStep) return "Kiln couldn't push";
  if (stop.limit) return "reached a usage limit";
  // It ran a session before what stopped it.
  if (stop.ranBefore) return "couldn't go on";
  if (stop.case === "could_not_start" || stop.launchFailure || stop.newSession || stop.kind === "plan" || stop.kind === "selection") return "couldn't start";
  if (ranNoSession(item.kind, stop)) return "hasn't passed its checks";
  return "ended early";
}

/**
 * What stops for the person before a pause they chose takes hold: the review a session is making ready, at
 * which Kiln drops the pause, and a phase that asks to merge early before it is done.
 */
function stopBeforePause(reading: Reading, sections: readonly PlanSection[]): RunHeaderView["beside"] {
  const { snapshot, run, facts } = reading;
  const { pause, requirements } = snapshot;
  const finishing = (key: string) => pause.run?.rows.some(row => row.kind === "finishing" && row.activityKey === key);
  const merging = run.work.find(item => item.kind === "phase" && (item.state === "running" || finishing(item.key)) && facts.earlyMergeStops?.some(one => one.id === item.key));
  if (merging) return earlyMergeStop(merging.key);
  const [only] = run.work;
  if (!requirements || !pause.pending || run.work.length !== 1 || only!.state !== "running" || feedbackAhead(only!)) return undefined;
  if (only!.kind !== "review" && only!.kind !== "refresh" && only!.kind !== "feedback") return undefined;
  const kind = requirements.atReview ?? (only!.kind === "review" ? reviewOf(stageRow(snapshot, only!.key)) : undefined);
  const stops = requirements.atReview ? requirements.returnsToReview : kind === "final" || kind === "early" && stopsAtEarlyReview(snapshot);
  return stops ? nextStop(reading, sections) : undefined;
}
const earlyMergeStop = (id: string) => ({ label: "Next stop for you", value: `Phase ${id}, which needs your permission to merge early` });

/** The pause the person chose, until it takes hold: it is the first thing that will wait for them. */
function chosenPause({ snapshot, run, facts }: Reading): RunHeaderView["beside"] {
  if (snapshot.pause.waitsFor !== undefined) return { label: "Next stop for you", value: `Your pause, after phase ${snapshot.pause.waitsFor}` };
  if (!run.work.length) return pausesBeforeNext(snapshot) ? { label: "Next stop for you", value: "Your pause, before anything new starts" } : undefined;
  const once = (items: readonly WorkItem[], end: string) => `Your pause, once ${workNames(snapshot, items)} ${items.length > 1 ? "are" : "is"} ${end}`;
  const ofRun = snapshot.pause.run?.phase === "pausing" ? snapshot.pause.run : undefined;
  if (ofRun || run.work.every(item => item.state === "pausing")) {
    const finishing = run.work.filter(item => ofRun?.rows.some(row => row.kind === "finishing" && row.activityKey === item.key));
    if (finishing.length) return { label: "Next stop for you", value: once(finishing, "done") };
    const stopping = run.work.filter(item => item.state === "pausing");
    return { label: "Next stop for you", value: once(stopping.length ? stopping : run.work, "stopped") };
  }
  if (!snapshot.pause.pending) return undefined;
  const [only] = run.work;
  if (run.work.length === 1 && feedbackAhead(only!)) return { label: "Next stop for you", value: "Your pause, before your feedback is worked in" };
  if (run.work.length === 1 && facts.work?.[only!.key]?.preparesFirst) return { label: "Next stop for you", value: `Your pause, before phase ${only!.key} starts its own work` };
  // A phase Kiln still prepares gives its place back and starts once the run goes on, so the pause isn't after it.
  const { decided, later } = underPauseAfter(snapshot, run.work.filter(item => item.kind === "phase"), facts.work ?? {});
  const back = new Set([...decided, ...later]);
  const ends = run.work.filter(item => !back.has(item.key));
  return { label: "Next stop for you", value: ends.length ? `Your pause, after ${workNames(snapshot, ends)}` : `Your pause, before ${phasesWord([...back])} ${back.size > 1 ? "start their sessions" : "starts its session"}` };
}

/** Whether the work is delivered, its merge at most still to finish: nothing planned lies ahead. */
const prOpened = ({ snapshot, run }: Reading) => delivered(snapshot) || run.work.some(item => item.kind === "merge");

/** The next planned stop for the person that still lies ahead (AC-JOURNEY-04). */
function nextStop(reading: Reading, sections: readonly PlanSection[]): RunHeaderView["beside"] {
  const { snapshot, run } = reading;
  if (prOpened(reading)) return undefined;
  const label = "Next stop for you";
  if (snapshot.requirements) {
    const at = snapshot.requirements.atReview;
    // Kiln is making this review ready again, so it is what comes next, not a stop further on.
    if (at && snapshot.requirements.returnsToReview) return { label: "Next", value: `Your ${at} stakeholder review` };
    const ahead = (kind: "early" | "final") => {
      const row = countedStages(reading.requirements).find(one => reviewOf(one) === kind);
      const over = row && sections[0]!.rows.find(one => one.key === stageKeyOf(reading.requirements.findLast(other => reviewOf(other) === kind)!))?.state === "done";
      if (row ? over : planKnown(reading)) return undefined;
      const number = row && planNumber(snapshot, row);
      return { label, value: `The ${kind} stakeholder review${number ? `, at stage ${number}` : ""}` };
    };
    const early = at !== "early" && stopsAtEarlyReview(snapshot) && (planKnown(reading) || !snapshot.requirements.earlyReviewPassed) ? ahead("early") : undefined;
    if (early) return early;
    if (at !== "final") return ahead("final") ?? { label, value: "The final stakeholder review" };
    // With the build to follow the feedback, Kiln stops there once more while the refinement isn't confirmed (AC-FINAL-03 of Kiln Requirements Stages).
    if (snapshot.requirements.afterFinalFeedbackNeedsConfirmation) return { label, value: "The final stakeholder review, to confirm the refinement" };
  }
  const { rows } = planPhases(reading);
  // The person is asked for one before it starts, and a phase that may not merge early stops when it comes to, so that one can be under way.
  const attended = (row: PhaseView) => row.attended !== undefined && !run.work.some(item => item.key === row.id);
  const stop = rows.find(row => row.state !== "done" && row.state !== "split" && (attended(row) || reading.facts.earlyMergeStops?.some(one => one.id === row.id)));
  if (stop) return attended(stop) ? { label, value: `Phase ${stop.id}, which needs you there` } : earlyMergeStop(stop.id);
  const held = run.work.some(item => item.kind === "pull_request") ? 0 : reading.facts.holdingItems ?? 0;
  if (held) return { label, value: `${held === 1 ? "The item an audit" : `The ${held} items the audits`} left for you, before the final pull request` };
  if (mergesByItself(snapshot)) return undefined;
  const audits = auditKinds(sections[2]!.rows);
  const opening = run.work.some(item => item.kind === "pull_request");
  return { label, value: `The final pull request${opening ? "" : audits.length ? audits.every(kind => kind.done) ? "" : ", after the audits" : ", after the last phase"}` };
}
