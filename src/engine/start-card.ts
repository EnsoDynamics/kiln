// The start card (Kiln Follow Your Run UI AC-START-04, AC-START-06, AC-START-07; technical design
// "The Start Card"): what a start begins from, the models and settings it will use, what Kiln
// checked, and everything that holds it back with what settles each. Worked out from the snapshot,
// whose holds are the checks a start is refused by, so the card and a refusal say the same. At the
// final review of a PRD in several repositories it also says where those stand (Kiln Start the Build
// Repositories AC-CARD-01, AC-HOLD-01). No Node imports: the page uses its types and the review's names.

import type { MergeBranch } from "./engine.js";
import type { AgentView, RepositoryRow, Snapshot } from "./snapshot.js";
import { phasesWord } from "./parallel-view.js";
import { atOnceCards, atOnceWords } from "./phases-at-once.js";
import { atOnce, type SettingRowKey } from "./setting-rows.js";
import { OPTIONAL_STEPS, type OptionalStep } from "../state/optional-steps.js";
import type { PrdRecord } from "../state/records.js";

export type StartFrom = "source_material" | "requirements_begun" | "early_review" | "final_review" | "finished_documents";

/** One thing that keeps the start button from being pressed. */
export interface StartHold {
  key: string;
  text: string;
  /** The repository whose row in the Settings tab settles it, by Kiln's name for it. */
  repository?: string;
  /** What settles it: a tab that has the control, and what its link says when that isn't the tab's own words; the Accounts card, Kiln's own settings in place of a file it can't read, or reading everything again. */
  settle?: { tab?: "models" | "settings" | "review"; link?: string; accounts?: true; replaceSettings?: true; checkAgain?: true };
  /** Kiln is still reading it: nothing for the person to do. */
  waiting?: true;
  /** One of the checks of the documents, which finished documents list under what Kiln checked. */
  check?: true;
}

/** What the button says while feedback is worked in or a review is made again, and what is said under it. */
export interface StartWaits {
  for: "feedback" | "recheck";
  button: string;
  /** The button changes what comes next to the build. */
  startsAfter?: true;
  /** At the final review, feedback goes on to the build. */
  queued?: true;
  under?: string;
}

export interface StartCardView {
  from: StartFrom;
  heading: string;
  button: string;
  /** Requirements already begun: where the PRD stands. */
  standsAt?: string;
  models: string;
  settings: string[];
  /** A PRD in several repositories: where they stand, and whether a check the person waits for is reading them. */
  paused?: import("./start-from.js").StartPause;
  repositories?: { line: string; checking: boolean };
  /** Finished documents: what Kiln checked and counted, the documents, where they were read, and how much is built already. */
  checked?: { passed: boolean; counts: string; documents: { name: string; file: string }[]; readFrom?: string; built?: string };
  /** The start waits for the person to confirm that the documents have been refined. */
  refinement?: true;
  holds: StartHold[];
  waits?: StartWaits;
  /** Kiln is setting the run up. */
  starting?: true;
  /** Why the last start didn't happen, when no hold says it. */
  refused?: string;
  /** The phases still to build at which the run will stop for an early merge that isn't allowed, each with the branch it merges into. */
  earlyMergeStops?: EarlyMergeStop[];
}

/** What the plan says of the phases to come, when the snapshot has no documents of its own to read it from; and how many repositories a check the person waits for is reading. */
export interface StartPlanFacts { plannedPhases?: readonly { id: string; state: string; attended?: string }[]; earlyMergeStops?: readonly EarlyMergeStop[]; checkingRepositories?: number; pausedStart?: import("./start-from.js").StartPause }
export interface EarlyMergeStop { id: string; branch: string }

/**
 * The leaves this run will build that carry an `**Early merge:**` line (build preflight
 * AC-ATTEND-05): not closed, and at or after the start point. Each names the branch the line
 * gives, its text up to the first comma, as written. With early merges allowed, `allowedIn` are the
 * branches the permission is judged by, and a leaf it covers everywhere is left out.
 *
 *   earlyMergeStops([{ id: "3", earlyMerge: "develop, for AC-RET-04", closed: false, ... }], undefined)
 *   // [{ id: "3", branch: "develop" }]
 */
export function earlyMergeStops(phases: readonly { id: string; splitInto?: string[]; closed: boolean; earlyMerge?: string; repositories?: readonly string[] }[], startAt?: { id: string }, allowedIn?: readonly MergeBranch[]): EarlyMergeStop[] {
  return leavesFrom(phases, startAt).flatMap(leaf => {
    if (leaf.earlyMerge === undefined) return [];
    const branch = leaf.earlyMerge.split(",")[0]!.trim();
    return allowedIn && allowedFor(leaf.repositories ?? [], branch, allowedIn) ? [] : [{ id: leaf.id, branch }];
  });
}

/** Whether the permission covers every place a phase merges into early: the branch in each repository it names, or in the PRD's, which is listed first, when it names none. */
function allowedFor(repositories: readonly string[], branch: string, branches: readonly MergeBranch[]): boolean {
  const goesBy = ({ label, target }: MergeBranch) => { const path = target?.repository.replace(/^github\.com\//, ""); return [label, path, path?.split("/").at(-1)].map(name => name?.toLowerCase()); };
  const own = repositories.length ? repositories.map(name => branches.find(one => goesBy(one).includes(name.toLowerCase()))) : branches.slice(0, 1);
  // Of several repositories, the line's branch is the base of those it merges into.
  const into = own.filter(one => !one?.target || one.target.baseBranch === branch);
  return into.length > 0 && into.every(one => one?.covered);
}

/** The leaves still to build, from the start point on. */
function leavesFrom<Leaf extends { id: string; splitInto?: string[]; closed: boolean }>(phases: readonly Leaf[], startAt?: { id: string }): Leaf[] {
  const leaves = phases.filter(phase => phase.splitInto === undefined);
  const from = startAt === undefined ? 0 : Math.max(0, leaves.findIndex(leaf => leaf.id === startAt.id));
  return leaves.slice(from).filter(leaf => !leaf.closed);
}

export const REFINEMENT_TICK = "These documents have been through requirements refinement";
const count = (number: number, one: string, many: string) => `${number} ${number === 1 ? one : many}`;
/** "a", "a and b", "a, b and c". */
const joined = (items: readonly string[], word = "and") => items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} ${word} ${items.at(-1)}`;

const CARDS: Record<StartFrom, { heading: string; button: string }> = {
  source_material: { heading: "Ready to start?", button: "Start the requirements" },
  requirements_begun: { heading: "Ready to start?", button: "Continue the requirements" },
  early_review: { heading: "Happy with it?", button: "Continue to the technical design" },
  final_review: { heading: "Happy with it?", button: "Start the build" },
  finished_documents: { heading: "Ready to build?", button: "Start the build" },
};

/** The name of the start card's button, for words that say to press it anywhere else. */
export const startButton = (from: StartFrom): string => CARDS[from].button;

/** The button that starts a run that hasn't started, from its record: the terminal's words and a refusal name it as the page does. */
export function startButtonOf(record: Pick<PrdRecord, "origin" | "requirements">): string {
  if (!record.requirements || record.requirements.phase === "closed") return startButton("finished_documents");
  return startButton(record.origin?.kind === "prd" || record.requirements.standsAt !== undefined ? "requirements_begun" : "source_material");
}

/** Whether a PRD was written before this start, by hand or by a run of Kiln's that was reset: then the start goes on from where it stands, whatever the run's source material is. */
export const requirementsBegun = (requirements: NonNullable<Snapshot["requirements"]>): boolean => requirements.origin.kind === "prd" || requirements.standsAt !== undefined;

/** What a start would begin from, or nothing once the run is past every start. */
export function startsFrom(snapshot: Snapshot): StartFrom | undefined {
  const { requirements, documents } = snapshot;
  const at = requirements?.review?.kind ?? requirements?.atReview;
  if (at) return at === "early" ? "early_review" : "final_review";
  if (snapshot.feature.state !== "not_started") return undefined;
  if (requirements) return requirementsBegun(requirements) ? "requirements_begun" : "source_material";
  return documents ? "finished_documents" : undefined;
}

/**
 * The start card, on a page that has one.
 *
 *   startCard(snapshot)  // { from: "finished_documents", heading: "Ready to build?", button: "Start the build", models: "Your defaults for each kind of work", settings: ["One phase at a time", …], checked: { … }, refinement: true, holds: [] }
 */
export function startCard(snapshot: Snapshot, facts: StartPlanFacts = {}): StartCardView | undefined {
  const from = startsFrom(snapshot);
  if (!from) return undefined;
  const { requirements, documents } = snapshot;
  const waits = startWaits(snapshot, from);
  const stops = phaseStops(snapshot, facts);
  const repositories = from === "final_review" || from === "finished_documents" ? listedRepositories(snapshot) : [];
  const checking = from === "finished_documents" && snapshot.settings.baseCheck === "checking" ? repositories.length : facts.checkingRepositories;
  // What a build is checked for is read once the feedback is in (technical design, "The Review Tab"), all but its repositories.
  const holds = waits ? repositoryHolds(repositories) : startHolds(snapshot, from);
  if (!waits && from === "final_review" && repositories.length && checking !== undefined) holds.push({ key: "base", text: CHECKING_BASES, waiting: true });
  const refusal = requirements?.build?.startRefusal ?? requirements?.startError ?? documents?.startError;
  const refinement = from === "finished_documents" || requirements?.build?.refinementConfirmation === "needed" || !!requirements?.afterFinalFeedbackNeedsConfirmation || waits?.for === "feedback" && from === "final_review" && !!requirements?.refinementNeeded;
  return {
    from, ...CARDS[from], ...(facts.pausedStart ? { paused: facts.pausedStart } : {}),
    ...(from === "requirements_begun" && requirements?.standsAt ? { standsAt: requirements.standsAt } : {}),
    models: modelsLine(snapshot), settings: settingsLines(snapshot, from, stops),
    ...(repositories.length ? { repositories: { line: repositoriesStand(repositories, { ...(checking === undefined ? {} : { checking }), existingBranch: snapshot.settings.startedOn === "existing" || documents?.start?.from === "existing" }), checking: checking !== undefined } } : {}),
    ...(stops.early.length ? { earlyMergeStops: stops.early } : {}),
    ...(from === "finished_documents" && documents ? { checked: checkedDocuments(documents, holds) } : {}),
    ...(refinement ? { refinement: true as const } : {}),
    holds, ...(waits ? { waits } : {}),
    ...(documents?.starting || requirements?.starting ? { starting: true as const } : {}),
    ...(refusal && !waits && !holds.some(hold => refusal.includes(hold.text)) ? { refused: refusal } : {}),
  };
}

// ---- What the run will use --------------------------------------------------------------------

function modelsLine({ modelsTab }: Snapshot): string {
  const { table, changes = 0 } = modelsTab;
  if (table?.mode === "one_model") {
    const { agent, familyName, effort } = table.oneModel;
    return `${[agent, familyName, effort].filter(Boolean).join(" ")}, for everything`;
  }
  if (modelsTab.unreadable && !table) return modelsTab.unreadable.source === "prd" ? "This PRD’s own models, which Kiln can’t read" : "Your defaults, which Kiln can’t read";
  // The person's own defaults can't be read, so there is nothing to count this PRD's changes against.
  if (modelsTab.unreadable) return "This PRD’s own choice for each kind of work";
  return changes ? `Your defaults, with ${count(changes, "change", "changes")} for this PRD` : "Your defaults for each kind of work";
}

const STEP_NAMES: Record<OptionalStep, string> = { deliverable_review: "deliverable review", test_hardening: "test hardening", refactor_pass: "refactor pass" };

function settingsLines(snapshot: Snapshot, from: StartFrom, phases: PhaseStops): string[] {
  const { settingsRows, estimates, settings } = snapshot;
  const value = (key: SettingRowKey) => settingsRows.rows.find(row => row.key === key)?.value;
  const together = typeof value("phases_at_once") === "number" ? value("phases_at_once") as 1 | 2 | 3 : settings.phasesRun ? atOnce(settings.phasesRun) : 1;
  const figures = atOnceCards(estimates).find(one => one.value === together);
  const saves = together > 1 && estimates.basis !== "at_best" && figures?.less ? `, ${figures.time.toLowerCase()}` : "";
  const delivery = Number(value("delivery_audit_loops") ?? 0); const test = Number(value("test_audit_loops") ?? 0);
  const loops = (number: number) => number === 1 ? "loop" : "loops";
  const audits = delivery && test ? `Max ${delivery} delivery and ${test} test audit ${loops(Math.max(delivery, test))}`
    : delivery ? `Max ${delivery} delivery audit ${loops(delivery)}, no test audit` : test ? `Max ${test} test audit ${loops(test)}, no delivery audit` : "No audits";
  const off = (value("extra_steps") as readonly OptionalStep[] | undefined) ?? [];
  const skipped = OPTIONAL_STEPS.filter(step => off.includes(step)).map(step => STEP_NAMES[step]);
  const into = [...new Set(settingsRows.mergeBranches.filter(branch => branch.covered).map(branch => branch.target?.baseBranch).filter(base => base !== undefined))];
  return [
    `${atOnceWords(together)}${saves}`, audits,
    ...(skipped.length ? [`No ${joined(skipped, "or")}`] : []),
    waitsLine(snapshot, from, phases),
    ...(value("early_merges") === true && into.length ? [`May merge into ${joined(into)} during the build`] : []),
  ];
}

interface PhaseStops { attended: string[]; early: EarlyMergeStop[] }
/** The phases to come at which the run will stop for the person: those that need them there, and those that merge early where that isn't allowed. */
function phaseStops(snapshot: Snapshot, facts: StartPlanFacts): PhaseStops {
  const { documents, settingsRows } = snapshot;
  const plan = documents?.plan?.phases; const startAt = documents?.start?.startAt;
  const attended = plan ? leavesFrom(plan, startAt).filter(leaf => leaf.attended !== undefined) : (facts.plannedPhases ?? snapshot.phases.filter(row => (row.kind ?? "implementation") === "implementation")).filter(row => row.attended !== undefined && row.state !== "split" && row.state !== "done");
  const allowedIn = settingsRows.rows.find(row => row.key === "early_merges")?.value === true ? settingsRows.mergeBranches : undefined;
  return { attended: attended.map(one => one.id), early: plan ? earlyMergeStops(plan, startAt, allowedIn) : [...facts.earlyMergeStops ?? []] };
}

/** Where Kiln waits for the person from this start on. */
function waitsLine({ settingsRows, requirements }: Snapshot, from: StartFrom, phases: PhaseStops): string {
  const early = settingsRows.rows.find(row => row.key === "early_review");
  // Begun requirements may be past their early review: Kiln stops there only until the technical design is written.
  const earlyAhead = (from === "source_material" || from === "requirements_begun") && early?.value !== false && early?.mark !== "done" && !requirements?.designWritten;
  const final = from !== "finished_documents" && from !== "final_review";
  // A phase that needs the person there is named once, whatever else it stops for.
  const merging = phases.early.map(one => one.id).filter(id => !phases.attended.includes(id));
  const stops = [
    ...(final ? [earlyAhead ? "both stakeholder reviews" : "the final stakeholder review"] : []),
    ...(phases.attended.length ? [phasesWord(phases.attended)] : []),
    ...(merging.length ? [`the early ${merging.length > 1 ? "merges" : "merge"} of ${phasesWord(merging)}`] : []),
    ...(settingsRows.rows.find(row => row.key === "pull_request")?.value === true ? [] : ["the final pull request"]),
  ];
  return stops.length ? `Waits for you at ${joined(stops)}` : "Merges by itself, without waiting for you";
}

// ---- The repositories --------------------------------------------------------------------------

const CHECKING_BASES = "Checking the base branches on origin…";

/** The repositories the final review lists, of a PRD in several. */
const listedRepositories = ({ repositories }: Snapshot): readonly RepositoryRow[] => repositories.length > 1 && repositories.every(row => row.needs) ? repositories : [];

/**
 * Where the PRD's repositories stand, in one line (Kiln Start the Build Repositories AC-CARD-01).
 * `checking`: how many a check the person waits for is reading.
 *
 * One whose checkout Change asks about again is on this computer, so it isn't one Kiln can't find.
 *
 *   repositoriesStand(rows)  // "3 from develop, 1 from main"
 *   repositoriesStand(rows, { existingBranch: true })  // "All 4 merge into develop"
 *   repositoriesStand(rows.map(row => ({ ...row, unread: true })))  // "4, and Kiln hasn’t checked them yet"
 */
export function repositoriesStand(rows: readonly (Pick<RepositoryRow, "baseBranch" | "needs" | "unread"> & { question?: { field?: string } })[], { checking, existingBranch = false }: { checking?: number; existingBranch?: boolean } = {}): string {
  const needing = rows.filter(row => row.needs?.length);
  if (checking !== undefined) return `Checking ${checking} repositories…`;
  if (needing.length) {
    return needing.every(row => row.question?.field === undefined && row.needs!.every(need => need.kind === "where")) ? `${rows.length}, and Kiln can’t find ${needing.length} of them`
      : `${rows.length}, and ${needing.length} ${needing.length === 1 ? "needs" : "need"} an answer`;
  }
  if (rows.some(row => row.unread)) return `${rows.length}, and Kiln hasn’t checked them yet`;
  const bases = new Map<string, number>();
  for (const { baseBranch } of rows) bases.set(baseBranch, (bases.get(baseBranch) ?? 0) + 1);
  if (bases.size > 1) return [...bases].map(([base, number]) => `${number} ${existingBranch ? "into" : "from"} ${base}`).join(", ");
  return `${rows.length === 2 ? "Both" : `All ${rows.length}`} ${existingBranch ? "merge into" : "start from"} ${rows[0]!.baseBranch}`;
}

/** Everything the repositories need before the build can start, each linked to its own row. */
const repositoryHolds = (rows: readonly RepositoryRow[]): StartHold[] => rows.flatMap(row => row.needs!.map((need): StartHold => ({
  key: "repository", text: need.text, repository: row.name,
  settle: { tab: "settings", link: need.kind === "where" || need.kind === "which" ? "Answer it" : need.kind === "taken" ? "See how" : "Change repositories", checkAgain: true },
})));

// ---- Finished documents -------------------------------------------------------------------------

function checkedDocuments(documents: NonNullable<Snapshot["documents"]>, holds: readonly StartHold[]): NonNullable<StartCardView["checked"]> {
  const { prd, design, assumptions, plan, start } = documents;
  const open = assumptions?.notYetConfirmed ?? 0;
  const source = start?.planSource;
  const built = plan && builtLine(plan, start);
  return {
    // A branch, a folder or a repository that can't be used is a check of these documents too: files left uncommitted on the branch are said there.
    // So is its base branch, until Kiln has checked it on origin.
    passed: documents.checks.every(check => check.passed && !check.locate) && !holds.some(hold => /^(field_|base_|base$|repository$|start$)/.test(hold.key)),
    counts: [count(prd.criteriaCount, "criterion", "criteria"), ...(plan ? [count(plan.leafCount, "phase", "phases")] : []), open ? count(open, "open assumption", "open assumptions") : "no open assumptions"].join(", "),
    documents: [
      { name: "PRD", file: prd.file },
      ...(design ? [{ name: "Technical design", file: design.file }] : []),
      ...(assumptions ? [{ name: "Assumptions", file: assumptions.file }] : []),
      ...(plan ? [{ name: "Phase plan", file: count(plan.phaseDocCount, "phase document", "phase documents") }] : []),
    ],
    ...(source ? { readFrom: source.kind === "base_after_catch_up" ? `the latest commit on ${source.branch}, because the branch is brought up to date first` : source.branch } : {}),
    ...(built ? { built } : {}),
  };
}

/** "3 of 8 phases are already built on prd/customer-returns. The build starts with phase 4." */
function builtLine(plan: NonNullable<NonNullable<Snapshot["documents"]>["plan"]>, start: NonNullable<Snapshot["documents"]>["start"]): string | undefined {
  if (!plan.closedCount) return undefined;
  const on = start?.planSource ? ` on ${start.planSource.branch}` : "";
  const next = start?.startAt?.id ?? plan.phases.find(phase => !phase.splitInto && !phase.closed)?.id;
  const are = plan.closedCount === 1 ? "is" : "are";
  return next === undefined ? `${plan.leafCount === 1 ? "The one phase is" : `All ${plan.leafCount} phases are`} already built${on}.`
    : `${plan.closedCount} of ${count(plan.leafCount, "phase", "phases")} ${are} already built${on}. The build starts with phase ${next}.`;
}

// ---- What holds it ------------------------------------------------------------------------------

const FIELD_NAMES: Record<string, string> = { workspaceFolder: "Workspace folder", worktreePath: "Worktree", featureBranch: "Feature branch", baseBranch: "Base branch" };
/** The start checks' line for the phase documents, which the missing phase plan already says. */
const NO_PHASE_DOCUMENTS = "phase-*.md phase documents";
/** Whether a check's line only says that there are no phase documents, as the plan's own reading does. */
export const saysNoPhaseDocuments = (text: string): boolean => text.startsWith("No phase documents") || text.endsWith(NO_PHASE_DOCUMENTS);
const NO_PHASE_PLAN = "The requirements finished without a phase plan. Kiln builds only from phase documents.";
const ended = (text: string) => /[.!?…]$/.test(text) ? text : `${text}.`;
const needed = (agent: AgentView) => agent.neededBy.activities.length > 0 || agent.neededBy.fallbackOnly;

/**
 * Everything that keeps this start from going ahead, each as the engine refuses it. Empty is the
 * only thing that lets the button be pressed, beside the refinement tick.
 */
export function startHolds(snapshot: Snapshot, from: StartFrom): StartHold[] {
  const { settings, settingsRows, documents, requirements, repositories, exit } = snapshot;
  const holds: StartHold[] = [];
  // Two repositories can need the same thing, and each has a row of its own to settle it in.
  const add = (hold: StartHold) => { if (!holds.some(one => one.text === hold.text && (hold.repository === undefined || one.repository === hold.repository))) holds.push(hold); };
  if (exit?.holds) add({ key: "exit", text: exit.holds });
  if (from === "early_review") {
    for (const text of requirements?.review?.branchProblems ?? []) add({ key: "branch", text, settle: { checkAgain: true } });
    return holds;
  }

  if (from === "final_review") {
    const build = requirements?.build;
    if (build?.noPhasePlan) add({ key: "phase_plan", text: NO_PHASE_PLAN, settle: { tab: "review" } });
    for (const text of build?.checksFailed ?? []) if (!build?.noPhasePlan || !saysNoPhaseDocuments(text)) add({ key: "check", text: ended(text), check: true, settle: { checkAgain: true } });
    for (const hold of repositoryHolds(listedRepositories(snapshot))) add(hold);
    if (build?.reviewStale) add({ key: "review", text: build.reviewStale, settle: { tab: "review" } });
    for (const text of [build?.routeHold, ...build?.otherHolds ?? []]) {
      const hold = text ? routeHold(text) : undefined;
      // One thing still being read is enough to say; the next shows once it is read.
      if (hold && !(hold.waiting && holds.some(one => one.waiting))) add(hold);
    }
    return holds;
  }

  const listed = listedRepositories(snapshot);
  for (const hold of repositoryHolds(listed)) add(hold);
  const failed = documents?.checks.filter(check => !check.passed && !check.locate) ?? [];
  for (const check of failed) add({ key: "check", text: ended(check.text ?? check.name), check: true, settle: { checkAgain: true } });
  // A page with no list of checks still says which failed.
  for (const text of settings.startCheckFailures ?? []) add({ key: "check", text: ended(text), check: true, settle: { checkAgain: true } });
  if (settingsRows.unreadable?.holdsStart) add({ key: "settings_file", text: settingsRows.unreadable.reason, settle: { replaceSettings: true } });
  if (requirements?.sourceProblem) add({ key: "source", text: ended(requirements.sourceProblem), settle: { checkAgain: true } });
  const asking = repositories.filter(row => row.question);
  if (!listed.length) for (const row of asking) add({ key: "repository", text: row.question!.kind === "which" ? `Choose which checkout of ${row.question!.repository} Kiln uses.` : `Tell Kiln where ${row.question!.repository} is.`, settle: { tab: "settings" } });
  // Any other reason the engine gives for refusing Start stands in its own words.
  if (settings.startBlockedBy && !failed.length && !asking.length && !holds.length) add({ key: "start", text: ended(settings.startBlockedBy), settle: { checkAgain: true } });

  const prd = repositories.find(row => row.kind === "prd");
  for (const [field, message] of Object.entries(settings.fieldErrors)) {
    if (!message || field === "model" || listed.length && field === "baseBranch") continue;
    // An existing branch says everything that is wrong with it, not only what its field shows.
    for (const one of field === "featureBranch" && settings.branchProblems || [message]) add({ key: `field_${field}`, text: `${field === "baseBranch" && snapshot.feature.multiRepository && prd ? `${prd.label}’s base branch` : FIELD_NAMES[field] ?? field}: ${ended(one)}`, settle: { tab: "settings", checkAgain: true } });
  }
  if (!listed.length) for (const row of repositories) if (row.kind !== "prd" && row.fieldErrors.baseBranch) add({ key: `base_${row.name}`, text: `${row.label}’s base branch: ${ended(row.fieldErrors.baseBranch)}`, settle: { tab: "settings", checkAgain: true } });

  const { problem, spendingHold, otherHolds = [] } = settings.models;
  if (problem) add(routeHold(problem));
  const reading = snapshot.agents.find(agent => needed(agent) && (agent.pending || agent.billing?.pending));
  if (reading && !holds.some(hold => hold.key === "agents")) add({ key: "agents", text: reading.agentId === "codex" ? "Checking Codex information…" : reading.billing?.pending && reading.agentId !== "antigravity" ? "Checking Claude settings…" : `Reading ${reading.agent} information…`, waiting: true });
  for (const text of [...(spendingHold && !problem ? [spendingHold] : []), ...otherHolds]) {
    const hold = routeHold(text);
    // Billing is still being read because an agent is, or because it isn't ready: that is the thing to say.
    if (!hold.waiting || !reading && !problem) add(hold);
  }
  const checkingBases = snapshot.feature.multiRepository && repositories.some(row => row.baseCheck === "checking");
  if (settings.baseCheck === "checking" || checkingBases || requirements && settings.baseCheck === undefined) add({ key: "base", text: snapshot.feature.multiRepository ? CHECKING_BASES : `Checking ${settings.baseBranch || "the base branch"} on origin…`, waiting: true });
  return holds;
}

/** Why the models hold a start: an account still being read, separate charges or an account to settle, or an agent or a choice that can't be used. */
function routeHold(text: string): StartHold {
  if (text.startsWith("Reading ")) return { key: "agents", text, waiting: true };
  if (text.startsWith("Billing holds ")) return text.includes("Kiln is still checking how ") && !text.includes("Allow separate charges") ? { key: "billing", text, waiting: true } : { key: "billing", text, settle: { accounts: true, checkAgain: true } };
  return { key: "models", text, settle: { tab: "models", checkAgain: true } };
}

// ---- While feedback is worked in, or a review is made again ---------------------------------------

function startWaits({ requirements }: Snapshot, from: StartFrom): StartWaits | undefined {
  if (!requirements?.atReview || requirements.review) return undefined;
  const { button } = CARDS[from];
  const final = from === "final_review";
  if (requirements.refreshing === "recheck") return { for: "recheck", button, under: final ? "You see this review again once it is refreshed." : "Kiln goes on to the technical design once the review is refreshed. You can change the settings until then." };
  if (final) return requirements.afterFinalFeedback === "build"
    ? { for: "feedback", button: "Starts when your feedback is in", queued: true, under: "You can change the settings until then." }
    : { for: "feedback", button: "Start when my feedback is in", startsAfter: true };
  return requirements.returnsToReview ? { for: "feedback", button, under: "You see this review again once your feedback is in." }
    : { for: "feedback", button: "Continues when your feedback is in", under: "You can change the settings until then." };
}
