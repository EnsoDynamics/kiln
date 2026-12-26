import { CHECKING_SESSION, homeNeedsLine } from "../engine/parallel-view.js";
import { allHolds } from "../live/holds.js";
// What the home screen lists (Kiln Home Status and Navigation AC-TRACK-01 to 04, AC-GROUP-01 to 05,
// AC-DONE-01, AC-DONE-02, AC-BRANCH-02, AC-ASIDE-01 to 04; Kiln Requirements Stages AC-HOME-02,
// 03, 10, 13 for source material). One scan per repository reads Kiln's own records, the checkout
// and its worktrees, and Git on every local branch and every branch of origin as last fetched,
// reading commit subjects only to tell how a Finished line's work landed (landing.ts); gathers the facts for each piece of work and places it with
// `placeWork` (place.ts). Reads are cached by the commit they read.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, posix, resolve } from "node:path";
import { listWorktrees, runGit, type GitContext } from "../engine/git-reads.js";
import { expandHome } from "../engine/worktree-setup.js";
import { featureNameFor } from "../prd-location.js";
import { prdTitle, sourceTitle } from "../requirements/source-title.js";
import { readPhasePlan, leavesOf, cancelledLeavesOf, structureOf, type PlannedPhase } from "../plan/phase-plan.js";
import { recordedName } from "../engine/plan-repositories.js";
import { prdDeliveries } from "../engine/prd-deliveries.js";
import { parseGithubOrigin } from "../github-origin.js";
import { isPhaseFileName } from "../plan/phase-ids.js";
import { prdClosed, prdClosedReference, summaryOf } from "./prd-facts.js";
import { findLanding, type Landing, type SavedReceipt } from "./landing.js";
import { auditsSettled, runAudits, TURNED_OFF, wholeBuildAudits, type AuditCurrentness, type AuditSteps } from "./audits.js";
import { handRunStanding, handRunStandingRead, repositoriesElsewhere } from "./hand-run-standing.js";
import { blobsAt, cached, contains as commitContains, filesAt, isCached, prdFoldersAt, readFolderTrees, showAt, sourceFoldersNamedAt, text } from "../requirements/commit-reads.js";
import { heldAgainst, lineCopy, sharedBranchOf, tipsOf as tipsIn } from "../requirements/line-copy.js";
import { ignoredFiles, savedTimes, uncommittedFiles } from "./source-files.js";
import { auditCurrentness } from "../audit/admission.js";
import { untouchedBetweenAudits } from "../audit/workflow.js";
import { createHash } from "node:crypto";
import { branchesHolding, changedDirectories, documentsStand, partWayFiles, readBranchRefs, roundsNotCommitted, standsWithRound, type HoldingBranch } from "../requirements/branches.js";
import { briefName, initiativeRows, MissingContractsFile, type InitiativeRow } from "../requirements/source.js";
import type { Milestone, RequirementsOrigin } from "../requirements/stages.js";
import type { SavedWork } from "../control/private-state.js";
import { startedBranches } from "../engine/start-from.js";
import type { RunProbe } from "../control/client.js";
import { checkFoldersSync } from "../engine/folder-check.js";
import { sessionCommand } from "./session-command.js";
import { activityKeyKind, isAfterDeliveryKey } from "../state/activity-keys.js";
import { DELIVERY_TITLE, MERGE_TITLE, PLAN_PUSH_TITLE, PR_TITLE, phaseName } from "../engine/run-words.js";
import { PREFLIGHT_TITLE } from "../engine/preflight.js";
import { recordedStageNumber, unnamedStage } from "../engine/run-facts.js";
import { deliveryEnabled } from "../engine/development-delivery.js";
import { recordedAuditName } from "../audit/audit-names.js";
import { limitSentence } from "../session/usage-limit.js";
import { readSessionRecord, type OwnStep, type PrdRecord } from "../state/records.js";
import { needsYouRow, placeWork, waitsForPerson, type Group, type PlaceFacts } from "./place.js";
import { isSetAside, setAsideAt, type SetAsideFile } from "./set-aside.js";
import { BUILD_SKILL, DELIVERY_AUDIT, INTAKE_SKILL, PHASE_SPLIT_SKILL, TEST_AUDIT, checking, checkingSession, commitReader, handRunStage, known, mergeStep, phaseStep, unknown, type HandRunAnswer, type NextStep } from "./next-step.js";
import { planKeys, type RequirementsPlan } from "../requirements/plan.js";
import { idleWhy, notReadyWhy, readyPlannedWhy, readySourceWhy, type LineWhy } from "./why.js";
import { barsOf, buildTrack, type RequirementStatus, type TrackAt, type TrackInput, type TrackStage } from "./track.js";

export type HomeKind = "brief" | "intake" | "unfinished_intake" | "planned_prd";
export type BranchMark = "not_merged" | "origin_only" | "not_committed";
export type LineStateKind = "folder_missing" | "review" | "needs_you" | "ready_to_merge" | "working" | "usage_limit" | "paused" | "not_started" | "held" | "not_running" | "unreadable" | "unconfirmed";

/** One line on the home screen (technical design, "The home list"). */
export interface HomeItem {
  /** Stable across scans: the repository and the item's start path. */
  id: string;
  repository: string;
  /** The repository's main checkout, where `kiln run` for this item runs. */
  checkout: string;
  title: string;
  /** The start path `kiln run` takes for it. */
  path: string;
  /** Where the item is, shown on its line: a file, or a folder ending in `/`. */
  where: string;
  kind?: HomeKind;
  group: Group;
  /** The first paragraph of its PRD's Summary as plain text, on a line with a PRD that has one (AC-TRACK-05). */
  summary?: string;
  /** What runs next, on every line but a Finished one (Kiln Home Next Step AC-NEXT-01 to 08). */
  nextStep?: NextStep;
  /** Where the work stands, from source material to merge, on every unfinished line but source material and a folder Kiln can't start from (Kiln Home Next Step AC-PATH-01 to 09; Kiln Home Find Your Work AC-TRACK-01). */
  track?: TrackStage[];
  state?: { kind: LineStateKind; words: string; since?: string; resetsAt?: string; address?: string };
  /** The branch its documents are on, outside Finished (AC-BRANCH-02). */
  branch?: { name: string; marks: BranchMark[] };
  /** The branch `kiln run --branch` reads and starts a PRD from, when it is read from an unmerged branch. */
  startBranch?: string;
  /** When its documents last changed on the branch the line reads. */
  lastChanged?: string;
  /** A session works: the moving mark shows (AC-GROUP-03). */
  moving?: true;
  /** The step a run goes on with while it waits for the person: the line is under Needs you, and an exit interrupts the step (Kiln Run It Again AC-HOLD-02). */
  goingOn?: { words: string; since?: string };
  /** This home screen started the line's run (technical design, "One Tab"). */
  startedHere?: true;
  /** This home screen is starting the line's run, whose Kiln doesn't answer yet: placed from its record, and stopped by Exit Kiln as a run whose state can't be read (AC-GROUP-05, AC-EXIT-02). */
  starting?: true;
  /** The home waits for this run to finish its current step before it exits (AC-EXIT-05). */
  waitedFor?: true;
  button?: "open" | "review_and_start";
  canSetAside: boolean;
  canPutBack: boolean;
  /**
   * A Finished line's record (AC-FIN-01, AC-FIN-02). `build` is how it was built: `whole` for a PRD closed with no phase
   * document (AC-DONE-02). `phases` is the phases built, 0 for a PRD built whole or a plan whose every phase was
   * cancelled; `cancelled` the cancelled phases, when any (AC-READ-01). `landing` is the commit that brought the build,
   * or the final cancellation, to `sharedBranch`, and `landedAt` its date, when Kiln can find it. `landingChecking` says the
   * walk that finds them is still running on a home screen, so neither is known yet (Kiln Home Next Step AC-NEXT-08).
   */
  finished?: { build: "whole" | "phased"; phases: number; cancelled?: number; sharedBranch: string; landedAt?: string; landing?: Landing; landingChecking?: true };
  /** A folder under `source-material/` Kiln can't start from (Kiln Home Unrecognized Source Folders AC-FOLDER-01 to 05). */
  unstartable?: Unstartable;
  /** Which whole-PRD audits still cover the work, on an unfinished line with a PRD (AC-PATH-09). */
  audits?: AuditSteps;
  alsoChanges: string[];
  buildWaitsFor?: string[];
  /** Why the line is in its group, on a line under Idle, Ready to start or Not ready yet (Kiln Home Why Is This Here AC-WHY-01, AC-WHY-04, AC-WHY-05). */
  why?: LineWhy;
}

/**
 * A folder Kiln can't start from (Kiln Home Unrecognized Source Folders AC-FOLDER-01 to 05, AC-FIX-01 to 06): the brief's name
 * Kiln looks for, the folder's files by their paths within it, and, where the line asks the person to finish the folder, what
 * its See what to fix panel gives: the command that opens an agent session where the folder is, when the path can be quoted,
 * and the complete prompt.
 *
 *   { brief: "store-hours-brief.md", files: ["notes.md"], fix: { command: "cd /work/shop && claude", prompt: "Use the Enso Method's …" } }
 */
export interface Unstartable { brief: string; files: string[]; fix?: { command?: string; prompt: string } }

/** A folder name that marks a stakeholder's feedback, as the Enso Method's requirements-intake skill reads it (AC-FOLDER-02, first two rows). */
const FEEDBACK_NAME = /-feedback-\d{4}-\d{2}-\d{2}$|^discovery-findings-\d{4}-\d{2}-\d{2}$/;

export interface RepositoryScan {
  name: string;
  path: string;
  sharedBranch?: string;
  items: HomeItem[];
  /** Set-aside lines whose run worked since they were set aside: no longer set aside, whose entries whoever built the list removes (AC-ASIDE-04). */
  workedSinceAside: { checkout: string; path: string }[];
  /**
   * The slow reads a deferred scan left a line Checking for: each, once run, lets a scan after it settle that line (AC-NEXT-08).
   * One that answers `false` found nothing changed since the answer the scan already showed, so no scan needs to follow it.
   */
  checks: (() => Promise<void | false>)[];
}

/**
 * The installed method's plan as the home has it for a repository (technical design, "Reading the method and the repository"):
 * read, still being read, or unavailable; `retained` are the plans saved for earlier methods, which can place a run's reported
 * next skill while the current plan is unavailable (AC-NEXT-07).
 */
export interface MethodForHome { status: "read" | "reading" | "unavailable"; plan?: RequirementsPlan; retained?: RequirementsPlan[] }

export interface ScanInput {
  git: GitContext;
  repository: { name: string; path: string };
  /** Kiln's records for this repository. */
  works: SavedWork[];
  /** Each recorded run's Kiln, probed as `kiln status` probes it. */
  probe: (work: SavedWork) => Promise<RunProbe>;
  /** Every record under the state root, whichever repository holds its PRD: a started run's branches are no candidate for another PRD here, as `kiln run` reads them. Defaults to `works`. */
  allWorks?: SavedWork[];
  /** The set-aside file, when Kiln can read it; without it nothing is set aside and Set aside is unavailable. */
  setAside?: SetAsideFile;
  /** A run this home screen is starting whose controller doesn't answer yet: placed from its record and files, not as unreadable (AC-GROUP-05). */
  starting?: (work: SavedWork) => boolean;
  /** The installed method's plan for this repository; without one, a requirements stage's next step is unknown. */
  method?: MethodForHome;
  /** `defer` leaves a line whose next step needs a slow history read Checking, and returns the read in `checks`; `wait` (the default) reads it. */
  evidence?: "wait" | "defer";
}

/** Newest first, by the instant: `%cI` strings keep each committer's UTC offset, so they don't sort as text. */
export const newestFirst = (a: { lastChanged?: string }, b: { lastChanged?: string }) => (b.lastChanged ? Date.parse(b.lastChanged) : 0) - (a.lastChanged ? Date.parse(a.lastChanged) : 0);

/**
 * The last answer read for whether a started run's settled audit still covers its work, by run, audit and the run's worktree
 * commits: a deferred scan shows it while the run's uncommitted changes are read again behind it (AC-NEXT-08).
 */
const lastCurrent = new Map<string, { deliveryCurrent: boolean; testsCurrent: boolean }>();
const lastChange = (git: GitContext, cwd: string, commit: string, path: string) => cached(`date\0${cwd}\0${commit}\0${path}`, async () => (await text(git, cwd, ["log", "-1", "--format=%cI", commit, "--", path]))?.trim() || undefined);

/** Whether a file is the path, or inside it. */
const under = (file: string, path: string) => file === path || file.startsWith(`${path}/`);

const titleOf = (markdown: string, label: RegExp) => markdown.match(/^#\s+(.+?)\s*$/m)?.[1]?.replace(label, "").trim();
/** A time in a sentence, with its date unless it is today: "3:04 PM", "Dec 1, 3:04 PM". */
const time = (iso: string, now = new Date()) => {
  const at = new Date(iso);
  return at.toDateString() === now.toDateString() ? at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : at.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};
const kindWords = { brief: "A brief", intake: "An intake record" };
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/**
 * What a Ready to merge line says of its audits, after its build (AC-NEXT-05).
 *
 *   auditsDoneWords({ delivery: done, test: done })        // " and both audits are done"
 *   auditsDoneWords({ delivery: done, test: skipped })     // " and its delivery audit is done"
 */
function auditsDoneWords(audits: AuditSteps): string {
  const delivery = audits.delivery.status === "done";
  const test = audits.test.status === "done";
  return delivery && test ? " and both audits are done" : delivery ? " and its delivery audit is done" : test ? " and its test audit is done" : "";
}
const sentenceEnd = (words: string) => /[.!?…]$/.test(words) ? words : `${words}.`;

/** The milestones the record says: those named in the report of any requirements stage Kiln accepted (technical design, "Steps"). */
export function recordedMilestones(record: PrdRecord | undefined): Milestone[] {
  const stages = record?.requirements?.stages.filter(stage => stage.pushedSha) ?? [];
  const seen = new Map<string, Milestone>();
  for (const stage of stages) for (const one of stage.report?.milestones ?? []) if (!seen.has(one.name)) seen.set(one.name, one);
  return [...seen.values()];
}

/**
 * The requirements milestones a line has reached: those its record accepted, and those its documents show — a technical
 * design is the PRD refined, a phase plan the design ready (Kiln Home Next Step AC-PATH-02).
 */
function reachedMilestones(record: PrdRecord | undefined, hasDesign: boolean, phased: boolean): string[] {
  const reached = new Set(recordedMilestones(record).map(one => one.name));
  if (hasDesign || phased) reached.add("prd_refined");
  if (phased) reached.add("design_ready");
  return [...reached];
}

/** The last requirements stage finished, in the title its session reported. */
function lastStageTitle(record: PrdRecord): string | undefined {
  return record.requirements?.stages.filter(stage => stage.task === "stage" && stage.pushedSha).map(stage => stage.ran.at(-1)?.title ?? stage.expected?.title).findLast(title => !!title);
}

/** The activity a stop recorded in the record is on, with Kiln's own step when the stop names one, else the checks that failed (AC-GROUP-02). */
function recordedStop(record: PrdRecord): { key: string; failed: string[]; ownStep?: OwnStep } | undefined {
  // Once the run completed, only the merge or a push of the plan, which run after it, can stop it.
  const counts = (key: string) => !record.completedAt || isAfterDeliveryKey(key);
  const found = Object.entries(record.phases).find(([key, facts]) => facts.stop && counts(key));
  // At a billing hold the hold's page governs, so its own step isn't named, as on the run's own page.
  const stop = found?.[1].stop;
  if (found && stop) return { key: found[0], failed: stop.checks.filter(check => !check.passed).map(check => check.name), ...(stop.ownStep && !record.billing?.hold ? { ownStep: stop.ownStep } : {}) };
  const hold = record.billing?.hold;
  return hold && counts(hold.phaseKey ?? "") ? { key: hold.phaseKey ?? "", failed: [] } : undefined;
}

/** What a Needs you line says after a stop: Kiln's own step when it failed, else the checks Kiln couldn't confirm (AC-GROUP-02). */
function stopWords(stop: { failed: string[]; ownStep?: OwnStep } | undefined): string {
  if (stop?.ownStep) return " Kiln couldn't push the feature branch.";
  return stop?.failed.length ? ` Kiln couldn't confirm: ${stop.failed.join(", ")}.` : "";
}

/** A stopped activity's name, as the run page names its row. */
function activityName(record: PrdRecord, key: string): string {
  // A billing hold before any activity began names none.
  if (!key) return "The run";
  if (activityKeyKind(key) === "requirements") {
    const stage = record.requirements?.stages.find(one => `req-${one.activityId}` === key);
    return stage?.ran[0]?.title ?? stage?.expected?.title ?? (stage?.task === "review" ? "The stakeholder review" : "The requirements stage");
  }
  // An audit, the preflight, the pull request, the merge and a push of the plan by their rows' titles.
  const audit = record.completionAudits?.activities.find(one => `audit-${one.activityId}` === key);
  if (audit) return recordedAuditName(record, audit).title;
  const kind = activityKeyKind(key);
  if (kind === "preflight") return PREFLIGHT_TITLE;
  if (kind === "final_delivery") return deliveryEnabled(record) ? DELIVERY_TITLE : PR_TITLE;
  if (kind === "merge") return MERGE_TITLE;
  if (kind === "plan_push") return PLAN_PUSH_TITLE;
  if (kind === "run") return "The run";
  const named = record.plan?.find(phase => phase.id === key);
  return named ? `Phase ${key}` : phaseName(key).charAt(0).toUpperCase() + phaseName(key).slice(1);
}

/** The activity a pause holds, in a sentence as the run's header names it: a numbered stage by its number, and nothing for feedback or a review made again (Kiln Follow Your Run UI AC-JOURNEY-04). */
function heldName(record: PrdRecord, key: string): string | undefined {
  if (unnamedStage(record, key)) return undefined;
  const number = recordedStageNumber(record, key);
  return number ? `stage ${number}` : activityName(record, key).replace(/^Phase /, "phase ");
}

/** A run's header in one line of words, as its page's state row and line read: "Waiting for usage · Phases 3 and 4 · up to 2 at once · nothing else can start yet". */
const headerWords = (header: { label: string; subject?: string; additions: readonly string[] }) => [header.label, ...header.subject ? [header.subject] : [], ...header.additions].join(" · ");
/** A Pause now hold, read as the run's own header reads it: a takeover hold of any kind except delivery recovery (technical design, "Placing"). */
const pauseNowHold = (record: PrdRecord | undefined) => record ? allHolds(record).find(hold => hold.kind !== "delivery_recovery") : undefined;

/**
 * The path in a line's id: the source folder a started run began from, else the folder the line reads. A run started from source
 * material keeps the id its line had before its PRD folder existed, and a Ctrl+C press names a run by the same id (Kiln Home Find Your
 * Work, technical design "Ctrl+C").
 *
 *   linePath({ startedAt: "…", origin: { path: "source-material/returns" }, prdDirectory: "docs/prds/returns" }, "docs/prds/returns")
 *   // "source-material/returns"
 */
export function linePath(record: PrdRecord | undefined, directory: string): string {
  return (record?.startedAt !== undefined ? record.origin?.path : undefined) ?? directory;
}

/** The main checkout distinguishes same-named repositories. A started source run keeps its original path. */
export const homeLineId = (checkout: string, path: string): string => `${encodeURIComponent(checkout)}:${encodeURIComponent(path)}`;

/**
 * What one run is doing, read from its record and its probe answer (Kiln Home Find Your Work, technical design "Ctrl+C"): the
 * scan's placing and a Ctrl+C press both read a run this way, so the run a press names is the one the scan puts under Working now.
 * `ownLine`: the run has a line of its own, so Exit Kiln and Ctrl+C can name it; a record never started from source material has
 * none, and neither has a run with no record. `working`: the status line says so, or, from an older Kiln with no status line, its
 * feature state is implementing or waiting for usage. `unconfirmed`: its Kiln can't tell whether its session still runs, so an exit
 * may interrupt it (Kiln Run It Again AC-LIVE-01). `goingOn`: the run waits for the person while a step of it goes on, which an
 * exit interrupts too (Kiln Run It Again AC-HOLD-02). A run that doesn't answer can't be read.
 *
 *   runActivity(record, { state: "working", feature: "implementing", line: { working: true, doing: { text: "Running phase 3" }, … } })
 *   // { ownLine: true, state: "working", doing: { kind: "working", words: "Running phase 3" } }
 */
export function runActivity(record: PrdRecord | undefined, probe: RunProbe | undefined): { ownLine: boolean; state: "working" | "unconfirmed" | "unreadable" | "neither"; doing?: NonNullable<HomeItem["state"]>; goingOn?: NonNullable<HomeItem["goingOn"]> } {
  const ownLine = !!record && (!!record.prdDirectory || record.startedAt !== undefined);
  if (probe?.state === "unreadable") return { ownLine, state: "unreadable" };
  const live = probe && probe.state !== "not_running" ? probe : undefined;
  const working = live ? live.line ? live.line.working : live.feature === "implementing" || live.feature === "waiting" : false;
  if (!working && live?.line?.unconfirmed) return { ownLine, state: "unconfirmed", doing: { kind: "unconfirmed", words: CHECKING_SESSION } };
  const behind = live?.line?.going_on;
  if (!working) return { ownLine, state: "neither", ...(behind ? { goingOn: { words: behind.text, ...(behind.since ? { since: behind.since } : {}) } } : {}) };
  const limit = live?.line?.limit;
  const since = live?.line?.doing?.since;
  // While phases run side by side the line says what the run's header says, naming the phases waiting; with In parallel it adds the line's additions (Kiln Parallel Phases AC-PAGE-03).
  const header = live?.line?.header;
  return { ownLine, state: "working", doing: limit ? { kind: "usage_limit", words: header?.subject ? headerWords(header) : [`Waiting for ${limitSentence(limit.label)}`, ...header?.additions ?? []].join(" · "), ...(since ? { since } : {}), ...(limit.resets_at ? { resetsAt: limit.resets_at } : {}) }
    : { kind: "working", words: live?.line?.doing?.text ?? "Working", ...(since ? { since } : {}) } };
}

/** Scans one repository (technical design, "One scan function per repository"). */
export async function scanRepository(input: ScanInput): Promise<RepositoryScan> {
  const { git, works } = input;
  const scanOptions = input;
  const cwd = input.repository.path;
  const name = input.repository.name;
  const scan: RepositoryScan = { name, path: cwd, items: [], workedSinceAside: [], checks: [] };
  const method = input.method ?? { status: "unavailable" as const };
  // Every recorded run is probed at once, up to two seconds each, rather than one line after another (AC-NEXT-08).
  const probes = new Map(works.map(work => [work, input.probe(work)]));
  const probeOf = (work: SavedWork) => probes.get(work) ?? input.probe(work);
  const refs = await readBranchRefs(git, cwd);
  // Every branch's tip as one short part of a key: spelled out, thousands of branches would make each key hundreds of kilobytes.
  const everyTip = createHash("sha256").update([...refs.local.values(), ...refs.remote.values()].map(ref => `${ref.ref}=${ref.tip}`).sort().join(",")).digest("hex");
  const shared = await sharedBranchOf(git, cwd, new Set(refs.remote.keys()));
  if (shared) scan.sharedBranch = shared;
  const sharedLocal = shared ? refs.local.get(shared)?.tip : undefined;
  // A ref of a branch name, local first: whether it exists only on origin (AC-BRANCH-02).
  const refOf = (branch: string) => refs.local.get(branch) ?? refs.remote.get(branch);
  // The checkout's own branch, for what is only on disk where Kiln can't tell the shared branch.
  const checkoutBranch = async () => (await text(git, cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"]))?.trim() || undefined;
  const sharedRemote = shared ? refs.remote.get(shared)?.tip : undefined;
  const sharedRead = sharedLocal ?? sharedRemote;
  const sharedTips = [...new Set([sharedLocal, sharedRemote].filter((tip): tip is string => !!tip))];
  const localTips = new Set([...refs.local.values()].map(ref => ref.tip));
  // Origin's copy is read for what the local one lacks only when origin is ahead: when it is an ancestor, pulling would bring nothing (AC-HOME-03).
  const remoteAhead = !!sharedRemote && sharedRemote !== sharedLocal && !(sharedLocal && (await runGit(git, cwd, ["merge-base", "--is-ancestor", sharedRemote, sharedLocal])).exitCode === 0);
  // The repository's own address path, to drop it from the others a PRD changes when its phase documents name it that way (AC-HOME-10).
  const originUrl = (await text(git, cwd, ["config", "--get", "remote.origin.url"]))?.trim();
  const ownGithub = originUrl ? parseGithubOrigin(originUrl) : undefined;
  const ownAddress = ownGithub ? `${ownGithub.owner}/${ownGithub.name}` : undefined;
  const item = (path: string, fields: Omit<SourceDraft, "path">): SourceDraft => ({ path, ...fields });
  const asideFile = input.setAside;
  const starting = input.starting;
  const asideHere = (path: string) => !!asideFile && isSetAside(asideFile, cwd, path);
  // Source material nothing was written from: Ready to start or Not ready yet, unless set aside (AC-GROUP-01, AC-ASIDE-01).
  const addSource = async (where: "ready" | "notReady", draft: SourceDraft) => {
    const facts: PlaceFacts = { unreadable: false, everyPhaseBuilt: false, merged: false, working: false, unconfirmed: false, stoppedAtNeedsYou: false, reviewReady: false, onlyMergeLeft: false, folderMissing: false, roundPartWay: false, setAside: asideHere(draft.path), source: where };
    const group = placeWork(facts);
    const marks = draft.marks ?? [];
    // The branch the material was found on: the shared branch, or, where Kiln can't tell it, the branch that holds it (AC-BRANCH-02).
    const branchName = draft.branchName ?? shared;
    // Source material carries no track, set aside or not (Kiln Home Find Your Work AC-TRACK-01). A folder Kiln can't start from
    // leads with Needs you where its panel says what to fix, and shows its summary (AC-FOLDER-03, AC-FOLDER-05).
    const unstartable = draft.unstartable;
    const nextStep = unstartable ? known(unstartable.fix ? "Needs you" : "Next step", draft.sentence) : sourceNext(where, draft.sentence);
    const lastChanged = await sourceChanged(draft, branchName);
    scan.items.push({ id: homeLineId(cwd, draft.path), repository: name, checkout: cwd, title: draft.title, path: draft.path, where: draft.where, ...(draft.kind ? { kind: draft.kind } : {}), group,
      ...(draft.summary ? { summary: draft.summary } : {}),
      nextStep, ...(unstartable ? { unstartable } : {}),
      ...(branchName ? { branch: { name: branchName, marks } } : {}),
      ...(group === "ready" ? { button: "review_and_start" as const } : {}),
      canSetAside: !!asideFile && (group === "ready" || group === "notReady"), canPutBack: !!asideFile && group === "setAside",
      ...(lastChanged ? { lastChanged } : {}), alsoChanges: [], ...(draft.buildWaitsFor ? { buildWaitsFor: draft.buildWaitsFor } : {}),
      ...(draft.why && group === where ? { why: draft.why } : {}) });
  };
  // When a source line's folder last changed (AC-LINE-02): its newest commit on the branch the line reads or either copy of the
  // shared branch, or, where the folder has changes not committed in the checkout, the newest of those files. Another worktree
  // counts only where it holds a file the line is listed from that the shared branch lacks: its date is otherwise another branch's.
  // Material Git ignores has only its files' own times (Kiln Home Find Your Work AC-FACTS-01).
  const sourceChanged = async (draft: SourceDraft, branchName: string | undefined): Promise<string | undefined> => {
    const folder = draft.where.replace(/\/$/, "");
    const sourcePath = draft.sourceName ? `${folder}/${draft.sourceName}` : folder;
    const fromSource = folder.startsWith("source-material/");
    const sourceRoot = fromSource ? "source-material" : "docs/initiatives";
    const listedFrom = (draft.listedFrom ?? (draft.sourceName ? [draft.sourceName] : [])).map(file => `${folder}/${file}`);
    const heldAt = async (tip: string | undefined, path: string) => !!tip && (await filesAt(git, cwd, tip, sourceRoot)).some(file => under(file, path));
    const onShared = async (path: string) => await heldAt(sharedLocal, path) || await heldAt(sharedRemote, path);
    const candidates = new Set([sharedLocal, sharedRemote, ...tipsIn(refs, draft.changedOn)]);
    const times: number[] = [];
    for (const { path: worktree, branch } of worktrees) {
      // The checkout's own changes to the folder mark the line Not committed even without the file it is listed from.
      if (!existsSync(join(worktree, shared && resolve(worktree) === resolve(cwd) ? folder : sourcePath))) continue;
      if (fromSource && !shared && branchName && branchName !== (branch ?? "Detached HEAD") && worktree !== draft.foundIn) continue;
      if (shared && resolve(worktree) !== resolve(cwd)) {
        let only = false;
        for (const path of listedFrom.length ? listedFrom : [folder]) only ||= existsSync(join(worktree, path)) && !await onShared(path);
        if (!only) continue;
      }
      const head = (branch ? refs.local.get(branch)?.tip : undefined) ?? await headOf(worktree);
      candidates.add(head);
      const unseen = (await ignoredIn(worktree)).filter(file => under(file, folder));
      let listedIgnored = false;
      for (const path of listedFrom) listedIgnored ||= unseen.some(file => under(file, path)) && !await heldAt(head, path);
      times.push(...savedTimes(worktree, [...(await uncommittedFiles(git, worktree, [folder])).map(one => one.file), ...(listedIgnored ? unseen : [])]));
    }
    await Promise.all([...candidates].map(async tip => {
      if (!tip || !await heldAt(tip, sourcePath)) return;
      const at = await lastChange(git, cwd, tip, folder);
      if (at) times.push(Date.parse(at));
    }));
    return times.length ? new Date(Math.max(...times)).toISOString() : undefined;
  };

  // The names written on any branch: a PRD or initiative folder of the material's name hides it (AC-HOME-13, first row).
  const tips = [...new Set([...refs.local.values(), ...refs.remote.values()].map(ref => ref.tip))];
  await readFolderTrees(git, cwd, tips);
  // Each folder, with the first tip it was found on: with no shared branch known, that is the copy a PRD is read from.
  const written = new Map<string, string>();
  for (const tip of tips) {
    const listed = await prdFoldersAt(git, cwd, tip);
    for (const path of listed) if (!written.has(path)) written.set(path, tip);
  }
  const writtenName = (folder: string) => written.has(`docs/prds/${folder}`) || written.has(`docs/changes/${folder}`) || written.has(`docs/initiatives/${folder}`);
  const startedFrom = (path: string) => works.some(work => work.record.origin?.path === path && (work.record.startedAt !== undefined || !!work.record.prdDirectory));

  // Ready only when the checkout's copy of the folder is the local shared branch's commit, as the requirements start checks require (AC-HOME-03).
  const uncommitted = async (path: string, base = sharedLocal!): Promise<string | undefined> => {
    const dirty = await text(git, cwd, ["--literal-pathspecs", "status", "--porcelain", "--untracked-files=all", "--", path]);
    if (dirty) return `Changes under ${path}/ aren't committed on ${shared}. Commit them there and it moves up.`;
    const differs = await text(git, cwd, ["--literal-pathspecs", "diff", "--name-only", base, "--", path]);
    return differs ? `The checkout's copy of ${path}/ differs from ${shared}'s. Commit the source material on ${shared} and it moves up.` : undefined;
  };

  // Whether the checkout holds changes to a folder the line reads from origin's copy of the shared branch: not committed, or committed
  // as neither copy of the shared branch has it. A checkout only behind origin holds none (Kiln Home Find Your Work AC-FACTS-01).
  const changedBesideOrigin = async (path: string): Promise<boolean> => {
    if (!existsSync(join(cwd, path))) return false;
    if ((await uncommittedFiles(git, cwd, [path])).length) return true;
    // A checkout whose last commit to the folder the shared branch already has is only behind it.
    const last = (await text(git, cwd, ["--literal-pathspecs", "log", "-1", "--format=%H", "HEAD", "--", path]))?.trim();
    for (const tip of sharedTips) if (last && await commitContains(git, cwd, tip, last)) return false;
    for (const tip of sharedTips) if (!await text(git, cwd, ["--literal-pathspecs", "diff", "--name-only", tip, "--", path])) return false;
    return true;
  };
  const originMarks = async (path: string): Promise<BranchMark[]> => [...(await changedBesideOrigin(path) ? ["not_committed" as const] : []), "origin_only"];

  // ---- Source material under source-material/ ------------------------------------------
  const sourceFolders = new Map<string, { local: string[]; remote: string[]; checkout: string[] }>();
  const add = (folder: string, where: "local" | "remote" | "checkout", file: string) => {
    const entry = sourceFolders.get(folder) ?? { local: [], remote: [], checkout: [] };
    entry[where].push(file);
    sourceFolders.set(folder, entry);
  };
  for (const [where, tip] of [["local", sharedLocal], ["remote", remoteAhead ? sharedRemote : undefined]] as const) {
    if (!tip) continue;
    for (const file of await filesAt(git, cwd, tip, "source-material")) {
      const parts = file.split("/");
      if (parts.length >= 3) add(parts[1]!, where, parts.slice(2).join("/"));
    }
  }
  // The checkout and its worktrees, for files not yet committed; every other branch, for material committed off the shared branch.
  const listedWorktrees = await listWorktrees(git, cwd);
  const worktrees = listedWorktrees.ok ? listedWorktrees.worktrees : [{ path: cwd, branch: await checkoutBranch() }];
  const heads = new Map<string, Promise<string | undefined>>();
  const headOf = (worktree: string) => {
    let head = heads.get(worktree);
    if (!head) {
      head = text(git, worktree, ["rev-parse", "--verify", "HEAD"]).then(value => value?.trim());
      heads.set(worktree, head);
    }
    return head;
  };
  // The files Git ignores in each worktree's source folders, read once for every line.
  const ignoredHere = new Map<string, Promise<string[]>>();
  const ignoredIn = (worktree: string) => {
    let files = ignoredHere.get(worktree);
    if (!files) ignoredHere.set(worktree, files = ignoredFiles(git, worktree, ["source-material", "docs/initiatives"]));
    return files;
  };
  const onDisk = new Set<string>();
  // The first worktree holding each folder on disk, the main checkout first.
  const diskWorktree = new Map<string, string>();
  for (const worktree of worktrees) {
    const sourceRoot = join(worktree.path, "source-material");
    if (existsSync(sourceRoot)) for (const folder of readdirSync(sourceRoot)) {
      const path = join(sourceRoot, folder);
      try { if (!statSync(path).isDirectory()) continue; } catch { continue; }
      for (const file of readdirSync(path)) add(folder, "checkout", file);
      if (!onDisk.has(folder)) diskWorktree.set(folder, worktree.path);
      onDisk.add(folder);
    }
  }
  // The folders a document under docs/ names, on any branch: each is feedback (AC-FOLDER-02, third row). Read once, when a folder needs it.
  let mentioned: Set<string> | undefined;
  const namedInDocs = async () => {
    if (mentioned) return mentioned;
    mentioned = new Set();
    for (const tip of tips) {
      for (const one of await sourceFoldersNamedAt(git, cwd, tip)) mentioned.add(one);
    }
    return mentioned;
  };
  // A folder's files by their paths within it: those Git tracks or would track, from the copy on disk where there is one, else
  // from the first branch holding it, the local shared branch first (AC-FOLDER-01).
  const folderFiles = async (folder: string, found: { local: string[]; remote: string[] }): Promise<string[]> => {
    const prefix = `source-material/${folder}/`;
    const worktree = diskWorktree.get(folder);
    if (worktree) {
      const listed = ((await text(git, worktree, ["--literal-pathspecs", "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", prefix])) ?? "").split("\0").filter(Boolean);
      return [...new Set(listed)].filter(file => file.startsWith(prefix) && existsSync(join(worktree, file))).map(file => file.slice(prefix.length)).sort();
    }
    const tip = found.local.length ? sharedLocal : found.remote.length ? sharedRemote : holdersOf(folder)[0]?.ref.tip;
    return tip ? (await filesAt(git, cwd, tip, `source-material/${folder}`)).map(file => file.slice(prefix.length)).sort() : [];
  };
  // Each other branch holding a folder, local ones first, with the folder's files there by their paths within it.
  interface Holder { ref: { name: string; ref: string; tip: string }; files: string[] }
  const holders = new Map<string, Holder[]>();
  for (const ref of [...refs.local.values(), ...refs.remote.values()]) {
    if (ref.name === shared || ref.tip === sharedLocal || ref.tip === sharedRemote) continue;
    const files = new Map<string, string[]>();
    for (const file of await filesAt(git, cwd, ref.tip, "source-material")) {
      const [, folder, ...rest] = file.split("/");
      if (!folder || !rest.length) continue;
      const listed = files.get(folder);
      if (listed) listed.push(rest.join("/")); else files.set(folder, [rest.join("/")]);
    }
    for (const [folder, list] of files) {
      const earlier = holders.get(folder);
      if (earlier) earlier.push({ ref, files: list }); else holders.set(folder, [{ ref, files: list }]);
      if (!sourceFolders.has(folder)) sourceFolders.set(folder, { local: [], remote: [], checkout: [] });
    }
  }
  const holds = (files: string[], name: string) => files.some(file => under(file, name));
  // The branches holding a folder, or the file or received/ in it that makes it a line: a branch of the same name without it doesn't count.
  const holdersOf = (folder: string, name?: string): Holder[] => (holders.get(folder) ?? []).filter(one => !name || holds(one.files, name));
  const onlyAtOrigin = (holder: Holder | undefined) => !!holder?.ref.ref.startsWith("refs/remotes/");
  // Without a shared branch, name the place holding the recognized material: the branch checked out where it is on disk when that
  // branch holds it, else the first branch that does. A branch holding only other files in the folder isn't its branch.
  const sourceBranch = async (folder: string, sourceName?: string): Promise<Pick<SourceDraft, "branchName" | "marks" | "changedOn" | "foundIn">> => {
    const path = `source-material/${folder}`;
    const worktree = worktrees.find(one => sourceName ? existsSync(join(one.path, path, sourceName)) : one.path === diskWorktree.get(folder));
    const holding = holdersOf(folder, sourceName);
    const holder = holding.find(one => !onlyAtOrigin(one) && one.ref.name === worktree?.branch) ?? holding[0];
    const branchName = holder?.ref.name ?? worktree?.branch ?? (worktree && await headOf(worktree.path) ? "Detached HEAD" : undefined);
    const notCommitted = !holder || !!worktree && (onlyAtOrigin(holder) || (await uncommittedFiles(git, worktree.path, [path])).length > 0);
    return { ...(branchName ? { branchName } : {}), ...(holder ? { changedOn: holder.ref.name } : {}), ...(worktree ? { foundIn: worktree.path } : {}),
      marks: [...(notCommitted ? ["not_committed" as const] : []), ...(onlyAtOrigin(holder) ? ["origin_only" as const] : [])] };
  };
  for (const [folder, found] of sourceFolders) {
    const path = `source-material/${folder}`;
    if (startedFrom(path) || writtenName(folder)) continue;
    const brief = briefName(folder);
    const intake = `${folder}-requirements-intake.md`;
    const named = (files: string[]) => files.includes(brief) ? brief : files.includes(intake) ? intake : undefined;
    const local = named(found.local);
    const remote = named(found.remote);
    // On disk, else on the first other branch holding one.
    const onBranches = holdersOf(folder);
    const checkout = named(found.checkout) ?? onBranches.map(one => named(one.files)).find(one => !!one);
    const receivedHolder = holdersOf(folder, "received")[0];
    const receivedOnDisk = found.checkout.includes("received");
    // Beside a brief or record, received/ on other branches counts only on the first one holding the folder.
    const received = receivedOnDisk || holds(found.local, "received") || holds(found.remote, "received") || !!receivedHolder && (receivedHolder === onBranches[0] || !local && !remote && !checkout);
    const words = featureNameFor(folder);
    // A folder holding none of the names Kiln starts from is listed for the person to finish, unless it is feedback (Kiln Home Unrecognized Source Folders AC-FOLDER-01, AC-FOLDER-02).
    if (!local && !remote && !checkout && !received) {
      if (FEEDBACK_NAME.test(folder) || (await namedInDocs()).has(folder)) continue;
      const files = await folderFiles(folder, found);
      if (!files.length) continue;
      const summary = `In source-material/, ${files.length} ${files.length === 1 ? "file" : "files"}, none named as a brief.`;
      const base = { title: words, where: `${path}/`, summary };
      if (!shared) {
        await addSource("notReady", item(path, { ...base, ...await sourceBranch(folder), sentence: "Kiln can't tell the shared branch. Run git remote set-head origin --auto, and this is placed.", unstartable: { brief, files } }));
        continue;
      }
      // The first place that fits decides what the line asks (AC-FOLDER-05): the local shared branch, origin's copy of it, the checkout, another worktree, another branch.
      const worktree = diskWorktree.get(folder);
      const otherWorktree = !found.local.length && !found.remote.length && !!worktree && resolve(worktree) !== resolve(cwd);
      const onBranch = !found.local.length && !found.remote.length && !worktree ? onBranches[0]?.ref.name : undefined;
      const fix = (where: string, session: string) => ({ ...(sessionCommand(session) ? { command: sessionCommand(session)! } : {}),
        prompt: `Use the Enso Method's requirements-intake skill. source-material/${folder}/ ${where}, but it was brought in without that skill, so Kiln can't find its brief. Finish bringing it in, commit it on ${shared}, and stop there.` });
      const sentence = `One file here is probably the brief, but it isn't named ${brief}, so Kiln won't start from it.`;
      if (found.local.length) await addSource("notReady", item(path, { ...base, marks: await uncommitted(path) ? ["not_committed"] : [], sentence, unstartable: { brief, files, fix: fix("is already in this repository", cwd) } }));
      else if (found.remote.length) await addSource("notReady", item(path, { ...base, marks: await originMarks(path), sentence: `Committed on origin's ${shared} only. Bring your local ${shared} up to date, and Kiln shows what to fix.`, unstartable: { brief, files } }));
      else if (onBranch) await addSource("notReady", item(path, { ...base, changedOn: onBranch, marks: ["not_committed", ...(onlyAtOrigin(onBranches[0]) ? ["origin_only" as const] : [])], sentence, unstartable: { brief, files, fix: fix(`is on the branch ${onBranch} of this repository`, cwd) } }));
      else await addSource("notReady", item(path, { ...base, marks: ["not_committed"], sentence, unstartable: { brief, files, fix: fix("is already in this repository", otherWorktree ? worktree! : cwd) } }));
      continue;
    }
    const sourceName = local ?? remote ?? checkout;
    const kind = sourceName === brief ? "brief" : sourceName === intake ? "intake" : "unfinished_intake";
    if (!shared) {
      const NO_SHARED = "Kiln can't tell the shared branch. Run git remote set-head origin --auto, and this is placed.";
      // Named by the branch it was found on, else the branch of the worktree holding it, where it isn't committed.
      const material = sourceName ?? "received";
      const branch = await sourceBranch(folder, material);
      await addSource("notReady", item(path, { title: words, where: `${path}/`, kind, sourceName: material, ...branch, sentence: NO_SHARED, why: notReadyWhy({ where: `${path}/`, sentence: NO_SHARED,
        held: [`Kiln can't tell this repository's shared branch, so it can't tell whether this is committed there.`, ...(branch.branchName ? [`Kiln found it on ${branch.branchName}.`] : [])],
        move: "Kiln places it once it can tell the shared branch, after git remote set-head origin --auto." }) }));
      continue;
    }
    // A folder holding received/ with no intake record on the local shared branch is an intake not finished, even beside a brief: the first row that fits is Not ready yet, with the one step left (HOME-004, AC-HOME-03).
    if (received && !found.local.includes(intake)) {
      const record = `${path}/${intake}`;
      const inWorktree = worktreePathsOf(listedWorktrees, cwd).some(worktree => existsSync(join(worktree, record)));
      const recordHolder = holdersOf(folder, intake)[0];
      const branchHolding = recordHolder?.ref.name;
      // received/ that only origin's copy of the shared branch holds: the local shared branch lacks the material, so the line says to pull it (AC-FETCH-03).
      const receivedOnOriginOnly = !receivedOnDisk && holds(found.remote, "received") && !holds(found.local, "received");
      const onSharedCopy = holds(found.local, "received") || holds(found.remote, "received");
      // received/ neither on disk nor on the shared branch is only on the first other branch holding it.
      const receivedOnly = !onSharedCopy && !receivedOnDisk ? receivedHolder : undefined;
      const onlyOn = receivedOnly ? `, only on ${receivedOnly.ref.name}` : "";
      const sentence = found.remote.includes(intake) ? `Its intake record is committed on origin's ${shared} only. Bring your local ${shared} up to date and it moves up.`
        : inWorktree || branchHolding ? `Its intake record isn't committed on ${shared}${branchHolding ? `, only on ${branchHolding}` : ""}. Commit ${record} there and it moves up.`
        : receivedOnOriginOnly ? `Material brought in under received/ is committed on origin's ${shared} only, and its intake record isn't written yet. Bring your local ${shared} up to date, write the record, and this moves up.`
        : `Material brought in under received/${onlyOn}, and its intake record isn't written yet. When it is, this moves up.`;
      // Not committed only where something isn't committed on the shared branch; On origin only where what the line shows is only on origin (AC-BRANCH-02).
      const changed = onDisk.has(folder) && (found.local.length ? !!await uncommitted(path) : await changedBesideOrigin(path));
      const notCommitted = inWorktree || !!recordHolder || changed || !onSharedCopy;
      const originOnly = found.remote.includes(intake) || onlyAtOrigin(recordHolder) && !inWorktree || receivedOnOriginOnly || onlyAtOrigin(receivedOnly);
      const changedOn = (recordHolder ?? receivedOnly)?.ref.name;
      const [held, once] = found.remote.includes(intake) ? [`Its intake record is committed on origin's ${shared} only.`, `your local ${shared} is brought up to date from origin`]
        : inWorktree || branchHolding ? [`Its intake record isn't committed on ${shared}${branchHolding ? `, only on ${branchHolding}` : ""}.`, `${record} is committed on ${shared}`]
        : receivedOnOriginOnly ? [`Material under received/ is committed on origin's ${shared} only, and no intake record is written.`, `your local ${shared} is up to date and ${record} is committed there`]
        : [`Material is brought in under received/${onlyOn}, and no intake record is written yet.`, `${record} is committed on ${shared}`];
      await addSource("notReady", item(path, { title: words, where: `${path}/`, kind, listedFrom: ["received", intake], ...(changedOn ? { changedOn } : {}), marks: [...(notCommitted ? ["not_committed" as const] : []), ...(originOnly ? ["origin_only" as const] : [])], sentence,
        why: notReadyWhy({ where: `${path}/`, sentence, held: [held], once, shared }) }));
      continue;
    }
    if (local && sharedLocal) {
      const kind: HomeKind = local === brief ? "brief" : "intake";
      const step = await uncommitted(path);
      if (step) {
        const held = step.startsWith("Changes") ? `Files under ${path}/ in the checkout have changes not committed on ${shared}.` : `The checkout's copy of ${path}/ differs from ${shared}'s.`;
        await addSource("notReady", item(path, { title: words, where: `${path}/`, kind, sourceName: local, marks: ["not_committed"], sentence: step, why: notReadyWhy({ where: `${path}/`, sentence: step, held: [held], once: `the checkout's copy of ${path}/ is committed on ${shared}`, shared }) }));
        continue;
      }
      const markdown = await showAt(git, cwd, sharedLocal, `${path}/${local}`);
      await addSource("ready", item(path, { title: sourceTitle(markdown) ?? words, where: `${path}/`, kind, sourceName: local, sentence: "",
        why: readySourceWhy({ kind, where: `${path}/`, folder, shared }) }));
      continue;
    }
    if (remote) {
      const sentence = `Committed on origin's ${shared} only. Bring your local ${shared} up to date and it moves up.`;
      await addSource("notReady", item(path, { title: words, where: `${path}/`, kind: remote === brief ? "brief" : "intake", sourceName: remote, marks: await originMarks(path), sentence,
        why: notReadyWhy({ where: `${path}/`, sentence, held: [`${remote === brief ? kindWords.brief : kindWords.intake} is committed on origin's ${shared}, and your local ${shared} doesn't have it yet.`], once: `your local ${shared} is brought up to date from origin`, shared }) }));
    } else if (checkout) {
      const what = checkout === brief ? kindWords.brief : kindWords.intake;
      // On a branch only where no disk copy of the file itself is there, whatever else of the folder is (AC-FACTS-01).
      const holder = found.checkout.includes(checkout) ? undefined : holdersOf(folder, checkout)[0];
      const only = holder?.ref.name;
      const sentence = `${what} not yet committed on ${shared}${only ? `, only on ${only}` : ""}. Commit it there and it moves up.`;
      await addSource("notReady", item(path, { title: words, where: `${path}/`, kind: checkout === brief ? "brief" : "intake", sourceName: checkout, ...(only ? { changedOn: only } : {}), marks: ["not_committed", ...(onlyAtOrigin(holder) ? ["origin_only" as const] : [])], sentence,
        why: notReadyWhy({ where: `${path}/`, sentence, held: [`${what} is ${only ? `committed only on ${only}` : "in this checkout or a worktree"}, not committed on ${shared}.`], once: `the ${checkout === brief ? "brief" : "intake record"} is committed on ${shared}`, shared }) }));
    }
  }

  // ---- Planned PRDs, read from the shared branch only -----------------------------------
  // Each initiative's PRD list at a tip, its rows or the reason they can't be read.
  const initiativesAt = async (tip: string) => {
    const found: { initiative: string; folder: string; list: string; heading: string; rows?: InitiativeRow[]; problem?: string; contract?: string }[] = [];
    const names = new Set((await filesAt(git, cwd, tip, "docs/initiatives")).map(file => file.split("/")[2]).filter((one): one is string => !!one));
    for (const initiative of names) {
      const folder = `docs/initiatives/${initiative}`;
      const list = `${folder}/${initiative}-initiative-prds.md`;
      const markdown = await showAt(git, cwd, tip, list);
      if (!markdown) continue;
      const heading = titleOf(markdown, /(?:\s+[—–-]\s+|\s+)Initiative PRDs$/i) ?? featureNameFor(initiative);
      try { found.push({ initiative, folder, list, heading, rows: await cached(`rows\0${cwd}\0${tip}\0${list}`, () => initiativeRows(git, cwd, tip, folder, markdown)) }); }
      catch (error) { found.push({ initiative, folder, list, heading, problem: (error as Error).message, ...(error instanceof MissingContractsFile ? { contract: error.contract } : {}) }); }
    }
    return found;
  };
  // A planned PRD with a PRD written from it: Kiln started it, or the folder its row names, or an initiative of that name other than its own, is on a branch (AC-HOME-13).
  const plannedWritten = (row: InitiativeRow, initiative: string, path: string) => startedFrom(path)
    || row.fromLine && (written.has(`docs/prds/${row.directory}`) || written.has(`docs/changes/${row.directory}`) || row.directory !== initiative && written.has(`docs/initiatives/${row.directory}`));
  const behind = `Committed on origin's ${shared} only. Bring your local ${shared} up to date and it moves up.`;
  const readLocal = sharedLocal ? await initiativesAt(sharedLocal) : [];
  // Read from the local shared branch, as `kiln run` reads it; what only origin's copy holds is one step from ready (AC-HOME-03).
  const readRemote = remoteAhead ? await initiativesAt(sharedRemote!) : [];
  // Every row the local list holds, whatever its status: the local list is the one `kiln run` reads.
  const listed = new Set<string>(readLocal.flatMap(one => (one.rows ?? []).filter(row => row.status !== "planned").map(row => `${one.folder}/${row.directory}`)));
  // A contracts file the local list links and only origin's copy holds: origin's clean read places the rows, one pull from ready (AC-HOME-03).
  const pulledContract = (folder: string) => readLocal.some(other => other.folder === folder && other.contract) && readRemote.some(other => other.folder === folder && other.rows);
  for (const [found, local] of [[readLocal, true], [readRemote, false]] as const) {
    for (const one of found) {
      if (local && one.contract && pulledContract(one.folder)) continue;
      if (!local && one.problem && readLocal.some(other => other.folder === one.folder)) continue;
      if (!local && !pulledContract(one.folder) && readLocal.some(other => other.folder === one.folder && other.problem)) continue;
      if (one.problem) {
        // A list with changes not committed on the shared branch is Not committed, its rows readable or not (AC-BRANCH-02).
        const marks: BranchMark[] = local ? (await uncommitted(one.folder) ? ["not_committed"] : []) : await originMarks(one.folder);
        const sentence = local ? `${one.problem} Its planned PRDs appear once it is.` : behind;
        if (!listed.has(one.folder)) await addSource("notReady", item(one.folder, { title: one.heading, where: `${one.folder}/`, kind: "planned_prd", marks, sentence,
          why: local ? notReadyWhy({ where: `${one.folder}/`, sentence, held: [`Kiln can't read the planned PRDs ${one.list} lists, on ${shared}.`], move: `Kiln shows its planned PRDs once ${one.list} and what it links can be read on ${shared}.`, ...(shared ? { shared } : {}) })
            : notReadyWhy({ where: `${one.folder}/`, sentence, held: [`Its initiative's PRD list, ${one.list}, is committed on origin's ${shared} only, and that copy can't be read.`], move: `Kiln shows its planned PRDs once your local ${shared} has ${one.list} and it can be read.`, ...(shared ? { shared } : {}) }) }));
        listed.add(one.folder);
        continue;
      }
      const rows = one.rows!;
      const step = local ? await uncommitted(one.folder) : undefined;
      const marks: BranchMark[] = local ? ["not_committed"] : await originMarks(one.folder);
      for (const row of rows.filter(entry => entry.status === "planned")) {
        const path = `${one.folder}/${row.directory}`;
        if (listed.has(path) || plannedWritten(row, one.initiative, path)) continue;
        listed.add(path);
        const title = `${one.heading}: ${row.name}`;
        if (!local || step) {
          await addSource("notReady", item(path, { title, where: `${one.folder}/`, kind: "planned_prd", marks, sentence: step ?? behind,
            why: notReadyWhy({ where: `${one.folder}/`, sentence: step ?? behind, ...(shared ? { shared } : {}),
              held: step ? [`${one.list} lists ${row.name} as planned.`, step.startsWith("Changes") ? `Files under ${one.folder}/ in the checkout have changes not committed on ${shared}.` : `The checkout's copy of ${one.folder}/ differs from ${shared}'s.`]
                : [`${one.list} lists ${row.name} as planned on origin's ${shared} only.`],
              once: step ? `the checkout's copy of ${one.folder}/ is committed on ${shared}` : `your local ${shared} is brought up to date from origin` }) }));
          continue;
        }
        // Its build waits for each PRD it depends on that the initiative doesn't mark in production (AC-HOME-02).
        const waits = row.dependsOn.filter(dependency => !rows.find(other => other.name.toLowerCase() === dependency.toLowerCase())?.status.startsWith("in production"));
        await addSource("ready", item(path, { title, where: `${one.folder}/`, kind: "planned_prd", sentence: waits.length ? `Its build waits for ${waits.join(", ")}.` : "", ...(waits.length ? { buildWaitsFor: waits } : {}),
          why: readyPlannedWhy({ list: one.list, row: row.name, directory: row.directory, shared: shared!, fromLine: row.fromLine }) }));
      }
    }
  }
  // An initiative list only in the checkout or a worktree, or committed only on another branch: each planned row it adds is one commit from ready (AC-HOME-03, AC-HOME-13 row 2).
  if (shared) {
    const copies: { list: string; folder: string; initiative: string; markdown: string; ref: string; on?: string; onOrigin?: boolean }[] = [];
    for (const worktree of worktreePathsOf(listedWorktrees, cwd)) {
      const root = join(worktree, "docs", "initiatives");
      if (!existsSync(root)) continue;
      for (const initiative of readdirSync(root)) {
        const list = `docs/initiatives/${initiative}/${initiative}-initiative-prds.md`;
        const file = join(worktree, list);
        if (existsSync(file)) copies.push({ list, folder: posix.dirname(list), initiative, markdown: readFileSync(file, "utf8"), ref: sharedLocal ?? sharedRemote ?? "HEAD" });
      }
    }
    for (const ref of [...refs.local.values(), ...refs.remote.values()]) {
      if (ref.name === shared || ref.tip === sharedLocal || ref.tip === sharedRemote) continue;
      for (const file of await filesAt(git, cwd, ref.tip, "docs/initiatives")) {
        const [, , initiative, fileName] = file.split("/");
        if (!initiative || fileName !== `${initiative}-initiative-prds.md`) continue;
        copies.push({ list: file, folder: posix.dirname(file), initiative, markdown: await showAt(git, cwd, ref.tip, file), ref: ref.tip, on: ref.name, onOrigin: ref.ref.startsWith("refs/remotes/") });
      }
    }
    for (const copy of copies) {
      const committed = [...readLocal, ...readRemote].find(one => one.folder === copy.folder);
      if (committed?.problem) continue;
      const heading = titleOf(copy.markdown, /(?:\s+[—–-]\s+|\s+)Initiative PRDs$/i) ?? featureNameFor(copy.initiative);
      const step = `Its initiative's PRD list isn't committed on ${shared}${copy.on ? `, only on ${copy.on}` : ""}. Commit ${copy.list} there and it moves up.`;
      const listHeld = `Its initiative's PRD list, ${copy.list}, isn't committed on ${shared}${copy.on ? `, only on ${copy.on}` : ""}.`;
      // A list committed only on an origin branch is on origin and not on this machine as well (AC-BRANCH-02).
      const copyMarks: BranchMark[] = ["not_committed", ...(copy.onOrigin ? ["origin_only" as const] : [])];
      let rows: InitiativeRow[];
      try { rows = await cached(`rows\0${cwd}\0${copy.ref}\0${copy.list}\0${copy.markdown}`, () => initiativeRows(git, cwd, copy.ref, copy.folder, copy.markdown)); }
      catch {
        // Its rows can't be read until what it links is committed too: the list is one line, one step from ready.
        if (!committed && !listed.has(copy.folder)) {
          listed.add(copy.folder);
          await addSource("notReady", item(copy.folder, { title: heading, where: `${copy.folder}/`, kind: "planned_prd", ...(copy.on ? { changedOn: copy.on } : {}), listedFrom: [posix.basename(copy.list)], marks: copyMarks, sentence: step,
            why: notReadyWhy({ where: `${copy.folder}/`, sentence: step, shared, held: [listHeld, "Kiln can't read its rows until what the list links is committed too."], move: `Kiln shows its planned PRDs once ${copy.list} and what it links are committed on ${shared}.` }) }));
        }
        continue;
      }
      for (const row of rows.filter(entry => entry.status === "planned")) {
        const path = `${copy.folder}/${row.directory}`;
        if (listed.has(path) || committed?.rows?.some(other => other.directory === row.directory) || plannedWritten(row, copy.initiative, path)) continue;
        listed.add(path);
        await addSource("notReady", item(path, { title: `${heading}: ${row.name}`, where: `${copy.folder}/`, ...(copy.on ? { changedOn: copy.on } : {}), listedFrom: [posix.basename(copy.list)], kind: "planned_prd", marks: copyMarks, sentence: step,
          why: notReadyWhy({ where: `${copy.folder}/`, sentence: step, shared, held: [`${copy.list} lists ${row.name} as planned.`, listHeld], once: `${copy.list} is committed on ${shared}` }) }));
      }
    }
  }

  // ---- PRDs -----------------------------------------------------------------------------
  // A record never started, which `kiln run` writes before Start, places nothing: the files do (AC-GROUP-05).
  const here = resolve(cwd);
  // A started run's branches are no candidate for another PRD, as `kiln run` reads them: completed runs, branch stems and earlier executions included (AC-HOME-13).
  // Matched as `kiln run` matches them (its startContext), so both exclude the same branches.
  const runBranches = (input.allWorks ?? works).flatMap(work => (work.record.repositories.some(entry => resolve(expandHome(entry.mainCheckoutPath)) === here) ? startedBranches(work.record) : []).map(branch => ({ branch, work })));
  const heldAll = shared ? await heldAgainst(git, cwd, shared, refs) : new Map<string, HoldingBranch[]>();
  const ownWork = (directory: string) => works.find(one => one.record.prdDirectory === directory || one.record.origin?.path === directory);
  // A branch another run started holds nothing for this directory's line.
  const ownHolding = (directory: string, list: HoldingBranch[]) => list.filter(one => !runBranches.some(other => other.branch === one.name && other.work !== ownWork(directory)));
  const holding = new Map([...heldAll].map(([directory, list]) => [directory, ownHolding(directory, list)] as const));
  // Each copy of a branch a line is judged against: the shared branch, or, where Kiln can't tell it, a started run's record's base (Placing).
  const tipsOf = (base: string | undefined) => tipsIn(refs, base);
  const contains = (tip: string, commit: string) => commitContains(git, cwd, tip, commit);
  const dirsAt = async (tip: string | undefined) => new Set(tip ? ((await text(git, cwd, ["ls-tree", "-d", "--name-only", tip, "--", "docs/prds/", "docs/changes/"])) ?? "").split("\n").filter(Boolean) : []);
  const onShared = await dirsAt(sharedRead);
  // A PRD only origin's copy of the shared branch holds, the local one being behind: placed from origin's copy, with the step `kiln run` needs.
  const onOrigin = remoteAhead ? await dirsAt(sharedRemote) : new Set<string>();
  // With no shared branch known, every PRD folder on any branch is listed, read from the first branch found holding it that another run didn't start: a PRD drafted on a run's branch is that run's line (AC-GROUP-01).
  const firstFree = new Map<string, string>();
  if (!shared) for (const ref of [...refs.local.values(), ...refs.remote.values()]) {
    for (const path of await prdFoldersAt(git, cwd, ref.tip)) {
      if (!/^docs\/(?:prds|changes)\/[^/]+$/.test(path) || firstFree.has(path) || runBranches.some(other => other.branch === ref.name && other.work !== ownWork(path))) continue;
      firstFree.set(path, ref.tip);
    }
  }
  const unplaced = [...firstFree.keys()];
  const directories = new Set<string>([...onShared, ...onOrigin, ...holding.keys(), ...unplaced, ...works.map(work => work.record.prdDirectory).filter((one): one is string => !!one)]);
  const worktreePaths = worktreePathsOf(listedWorktrees, cwd);
  for (const directory of directories) {
    const folder = posix.basename(directory);
    const work = ownWork(directory);
    const record = work?.record;
    const begun = record?.startedAt !== undefined ? record : undefined;
    const running = begun && !begun.completedAt ? begun : undefined;
    const probe = work ? await probeOf(work) : undefined;
    // The branch the line is judged against: the shared branch; where Kiln can't tell it, a started run reads its record's base, and a PRD with no started run has none (Placing).
    const base = shared ?? begun?.settings.baseBranch;
    const baseLocal = base ? refs.local.get(base)?.tip : undefined;
    const baseRemote = base ? refs.remote.get(base)?.tip : undefined;

    // Which copy is read, by the choice Documents found and a finished run's page make too (Kiln Pick Up Work Built by Hand, "Choosing the Branch").
    const copy = await lineCopy({ git, cwd, directory, refs, shared, record: begun, deliveries: record && work ? prdDeliveries(record, work.directory) : [],
      otherRunBranches: new Set(runBranches.filter(other => other.work !== work).map(other => other.branch)) });
    const { held, baseTips } = copy;
    const merged = copy.kind === "merged";
    const fromWorktree = copy.kind === "run_worktree";
    const saved = running?.repositories.find(entry => entry.kind === "prd")?.worktreePath ?? running?.settings.worktreePath;
    const worktree = saved ? expandHome(saved) : undefined;
    const runRef = copy.kind === "run_branch" || fromWorktree && copy.tip ? { name: copy.branch!, ref: copy.ref!, tip: copy.tip! } : undefined;
    const holdingBranch = copy.kind === "holding" ? copy.holding[0] : undefined;
    const behindOnly = copy.kind === "shared" && !begun && !onShared.has(directory) && onOrigin.has(directory);
    const firstFound = copy.kind === "first_found" ? copy.tip : undefined;
    const commit = copy.tip;
    const listAt = async (tip: string) => (await filesAt(git, cwd, tip, directory)).filter(file => posix.dirname(file) === directory).map(file => posix.basename(file));
    const names = fromWorktree ? readdirSync(join(worktree!, directory)) : commit ? await listAt(commit) : [];
    if (!names.includes(`${folder}-prd.md`) && !running) continue;
    const read = (fileName: string) => fromWorktree ? (existsSync(join(worktree!, directory, fileName)) ? readFileSync(join(worktree!, directory, fileName), "utf8") : "") : commit ? showAt(git, cwd, commit, `${directory}/${fileName}`) : "";
    const prd = await read(`${folder}-prd.md`);
    // A run from source material goes by its PRD's title once the PRD is written, whatever name its record still holds.
    const written = running?.origin && running.origin.kind !== "prd" ? prdTitle(prd) : undefined;
    const title = written ?? running?.featureName ?? prdTitle(prd) ?? featureNameFor(folder);
    const summary = summaryOf(prd);
    const phaseNames = names.filter(isPhaseFileName);
    let leaves: PlannedPhase[] = [];
    // Cancelled leaves: neither built nor left to build, counted apart (AC-READ-01).
    let cancelled = 0;
    // The cancelled phase documents, which a count of the plan's documents leaves out (AC-READ-01).
    let cancelledNames: string[] = [];
    let planReads = false;
    let repositories: string[] = [];
    if (phaseNames.length && (fromWorktree || commit)) {
      const plan = readPhasePlan(await Promise.all(phaseNames.map(async fileName => ({ fileName, markdown: await read(fileName) }))));
      leaves = leavesOf(plan);
      cancelled = cancelledLeavesOf(plan).length;
      cancelledNames = structureOf(plan).filter(phase => phase.cancelled).map(phase => phase.fileName);
      planReads = plan.problems.length === 0;
      // Every phase document's **Repositories:** line, split records included (AC-HOME-10).
      repositories = plan.phases.flatMap(phase => phase.repositories);
    }
    // A PRD built whole, with no phase document, counts as one phase closed of one (AC-DONE-02, technical design "Steps").
    const builtWhole = !phaseNames.length && prdClosed(prd);
    const closed = builtWhole ? 1 : leaves.filter(leaf => leaf.closed).length;
    const phaseCount = builtWhole ? 1 : leaves.length;
    // A plan whose every phase was cancelled is phased with nothing left to build, when the plan reads (AC-READ-01).
    const everyPhaseBuilt = (phaseCount > 0 || cancelled > 0 && planReads) && closed === phaseCount;
    // Each name as Kiln names the repository, as the engine does, so the PRD's own and a repository written two ways drop out (AC-HOME-10).
    const own = new Set([name, ...(running ? [running.repository.name] : [])]);
    const alsoChanges = running ? [...new Set([...running.repositories.filter(entry => entry.kind !== "prd").map(entry => entry.name), ...repositories.map(written => recordedName(running, written))])].filter(one => !own.has(one))
      : repositoriesElsewhere([{ repositories }], { name, address: ownAddress });
    // The method's files for a refinement in progress or feedback not yet applied: in the copy the line reads, or in another worktree
    // by the start check's rule, so a committed file left unchanged on a branch that forked mid-round doesn't count (AC-TRACK-03, AC-BEGIN-04).
    const anywhere = partWayFiles(folder).some(([file]) => worktreePaths.some(path => existsSync(join(path, directory, file))));
    const notCommitted = anywhere ? new Set((await roundsNotCommitted(git, cwd, directory)).map(one => one.file)) : new Set<string>();
    const present = (file: string) => names.includes(file) || notCommitted.has(file);
    const inProgress = partWayFiles(folder).some(([file]) => present(file));
    const path = linePath(record, directory);
    // The round part-way through whose work isn't committed: `kiln run` refuses the start until it finishes or stops (AC-BEGIN-04).
    const heldRound = begun ? new Set<string>() : notCommitted;

    // Which audits still cover the work: a PRD built whole schedules neither; a started run's record decides for it; work built by hand
    // is read from the copy the line reads, once every phase is built and the build isn't merged (AC-PATH-09). A finished run decides
    // only for its own copy: once its branch is merged into the base or gone, a line reading another branch reads phases built by
    // hand since, and their audits are read from the repository. So are they on its own branch once every phase is built and one was
    // added since the run (Kiln Pick Up Work Built by Hand AC-HAND-03): the record knows nothing of that phase's audits.
    const phased = leaves.length > 0 || cancelled > 0 && planReads;
    const planned = new Set((begun?.plan ?? []).map(phase => phase.id));
    const addedSinceRun = !!begun?.completedAt && copy.kind === "run_branch" && phased && everyPhaseBuilt && planned.size > 0 && leaves.some(leaf => !planned.has(leaf.id) && !begun.phases[leaf.id]?.doneAt);
    const runDecides = !!begun && !!work && (merged || !begun.completedAt || !!runRef) && !addedSinceRun;
    // The hand-run audit history read is a slow walk: a deferred scan leaves the line Checking and queues it, as the evidence read is (AC-NEXT-08).
    const handRun = phased && everyPhaseBuilt && !merged && !!commit && !fromWorktree && !runDecides;
    const standing = { git, cwd, tip: commit!, directory, sharedTips: [...baseTips, ...copy.deliveredHeads], alsoRepositories: alsoChanges, branch: holdingBranch?.name ?? (addedSinceRun ? runRef!.name : undefined) };
    const auditsPending = handRun && !builtWhole && evidenceMode() === "defer" && !handRunStandingRead(standing);
    if (auditsPending) scan.checks.push(async () => { await handRunStanding(standing); });
    // Whether a started run's settled audit still covers its work is read from its worktrees: a deferred scan leaves the line
    // Checking until it is read, rather than holding up every line in the repository (AC-NEXT-08).
    const runCheck = runDecides ? (evidenceMode() === "defer" ? deferredCurrent(begun!, work!.directory) : { current: auditCurrent(begun!, work!.directory), pending: () => false }) : undefined;
    const audits: AuditSteps = builtWhole ? wholeBuildAudits()
      : runDecides ? await runAudits(begun!, work!.directory, leaves, runCheck!.current, chain => { try { return untouchedBetweenAudits({ record: begun!, stateDirectory: work!.directory, git, signal: new AbortController().signal }, chain); } catch { return false; } })
      : handRun && !auditsPending ? await handRunStanding(standing).then(found => {
          // An audit the finished run's settings turn off stays Skipped: Continue carries them over.
          const off = (limit: number | undefined) => addedSinceRun && limit === 0;
          const limits = begun?.settings.auditLoops;
          return { delivery: off(limits?.deliveryLimit) ? { status: "skipped" as const, reason: TURNED_OFF } : { status: found.delivery.status }, test: off(limits?.testLimit) ? { status: "skipped" as const, reason: TURNED_OFF } : { status: found.test.status } };
        })
      : { delivery: { status: "to_come" }, test: { status: "to_come" } };
    // The repository's evidence for the copy the line reads, where the plan says what each stage shows (AC-NEXT-03, AC-PATH-03):
    // the step a hand-run PRD stands before, what each stage shows for the track, and a route the method takes at any stage.
    const evidenceTip = fromWorktree ? refOf(begun!.settings.featureBranch)?.tip : commit;
    // A build reads its own copy alone: other branches are weighed only for where its requirements stand.
    const lineEvidence: LineEvidence = merged ? {} : await evidenceFor({ directory, folder, names, tip: evidenceTip, held: runRef || fromWorktree ? undefined : held, ownCopy: phased || builtWhole || buildReached({ record: begun, leaves, builtWhole }), ...(fromWorktree ? { worktree: worktree! } : {}) });
    // Stakeholder feedback not yet applied comes before any stage, the build's and the merge included (AC-NEXT-03).
    const outside = lineEvidence.evidence?.answer.kind === "route" ? lineEvidence.evidence.answer.skill : undefined;
    // While the evidence is still being read, a route it may hold could still stand before the merge (AC-NEXT-08).
    const auditsUnread = auditsPending || !builtWhole && !!runCheck?.pending();
    const noAuditLeft = auditsSettled(audits) && !outside && !lineEvidence.pending && !auditsUnread;

    // Every phase built and merged from a branch of the run's own: a run built on the shared branch itself is "merged" as soon as its last phase closes, before its audits.
    const mergedFromRunBranch = everyPhaseBuilt && merged && !!begun && begun.settings.featureBranch !== base;
    const placed = facts({ work, record: begun, running, probe, everyPhaseBuilt, merged: merged, roundPartWay: inProgress, path, noShared: !base, mergedFromRunBranch, noAuditLeft });
    const group = placeWork(placed.place);
    // The build is the step the work is on: its requirements finished, a phase built or begun, or the PRD built whole (AC-PATH-03).
    const building = group !== "finished" && buildReached({ record: begun, leaves, builtWhole });

    // The branch the line reads, and its marks (AC-BRANCH-02).
    // A started run whose branch isn't made yet, in a folder with no copy of the documents, still names the run's branch.
    const readName = merged ? undefined : (commit || fromWorktree ? copy.branch : running?.settings.featureBranch ?? copy.branch);
    // On origin only: the copy read exists only as origin's branch, or only origin's copy of the shared branch holds it; with no shared branch known, no local branch holds the copy first found.
    const readRemoteOnly = merged ? !!commit && commit === baseRemote && commit !== baseLocal : runRef ? runRef.ref.startsWith("refs/remotes/") : fromWorktree ? false : holdingBranch ? holdingBranch.ref.startsWith("refs/remotes/")
      : firstFound && commit === firstFound ? !localTips.has(firstFound) : !!commit && commit === baseRemote && commit !== baseLocal;
    const notMerged = !!base && !merged && (!!holdingBranch || (runRef || fromWorktree) && held.some(one => one.name === begun!.settings.featureBranch));
    const marks: BranchMark[] = [...(notMerged ? ["not_merged" as const] : []), ...(readRemoteOnly ? ["origin_only" as const] : [])];
    const branch = group === "finished" ? undefined : merged ? { name: base!, marks: readRemoteOnly ? ["origin_only" as const] : [] } : readName ? { name: readName, marks } : undefined;

    let state: HomeItem["state"];
    // How far the build has got: phases built out of how many, or built whole.
    const builtCount = builtWhole ? "Built whole, not split into phases" : `${closed} of ${leaves.length} ${leaves.length === 1 ? "phase" : "phases"} built${cancelled ? `, ${cancelled} cancelled` : ""}`;
    const stand = (() => {
      if (building) return builtCount;
      // Where Kiln can't tell the stage reached, the documents that exist (AC-TRACK-03).
      if (begun?.requirements && begun.requirements.phase !== "closed") return lastStageTitle(begun) ?? begun.requirements.standsAt ?? documentsStand(names, folder, cancelledNames);
      // With no record: the documents that exist, naming the round whose work isn't committed when one holds the start back.
      // A plan's size counts its leaves, as the Build bar does, not split parents.
      const documents = leaves.length ? `Phase plan of ${leaves.length} written` : documentsStand(names, folder, cancelledNames);
      return standsWithRound(documents, heldRound.size ? file => heldRound.has(file) : present, folder);
    })();
    // What a Needs you line needs, set aside or not (AC-GROUP-02, AC-NEXT-05).
    let needsWords = "";
    const waits = group === "needsYou" || group === "setAside" && waitsForPerson(placed.place);
    if (waits) {
      const row = needsYouRow(placed.place);
      if (row === "folder_missing") { state = { kind: row, words: "Folder missing" }; needsWords = `The folder Kiln set this run up in is gone. ${sentenceEnd(stand)} Open it to set the run up again.`; }
      else if (row === "review") {
        state = { kind: row, words: "Waiting for your review" };
        needsWords = reviewSentence(begun, probe);
      } else if (row === "needs_you") {
        state = { kind: row, words: "Needs you" };
        const stop = begun ? recordedStop(begun) : undefined;
        const unprepared = !stop && !!probe?.line?.preparation_stopped;
        const which = stop ? activityName(begun!, stop.key) : "The run";
        // During the build every stop gives the count: a phase, the preflight, an audit, the pull request, the merge or a billing hold (AC-TRACK-03).
        const count = building && !builtWhole ? `, with ${builtCount}` : "";
        const where = building && stop && activityKeyKind(stop.key) === "phase" ? `Build stopped in phase ${stop.key}${count}.` : stop?.ownStep ? `${which} is committed${count}.` : `${which} stopped${count}.`;
        // While phases run side by side the line names the phases stopped, or the stop of the whole run, as the run's header does (Kiln Parallel Phases AC-PAGE-03).
        const header = probe?.line?.header;
        needsWords = unprepared ? "Preparing the new phases stopped. Open it and retry the preparation." : homeNeedsLine(`${where}${stopWords(stop)}`, header);
      } else state = { kind: row, words: "Ready to merge" };
    } else if (group !== "finished" && placed.state) state = placed.state;

    // What runs next (AC-NEXT-01 to 07): a Needs you line leads with the person's action, a live run with what it is on, the
    // build with its next phase or audit, and a requirements stage with what the run recorded or the repository shows. `at` is
    // the step the track highlights for it (AC-PATH-03, AC-PATH-08).
    let nextStep: NextStep | undefined;
    let at: TrackInput["next"];
    let requirementsDone: number | undefined;
    let evidenceBranch: EvidenceBranch | undefined;
    // The build is where the line stands once the plan or a whole build is there and no run still holds its requirements open.
    const buildFrom = building || (phased || builtWhole) && !(begun?.requirements && begun.requirements.phase !== "closed");
    if (group === "finished") nextStep = undefined;
    else if (waits) {
      if (needsYouRow(placed.place) === "ready_to_merge") {
        nextStep = known("Needs you", mergeStep(readName, base!), { detail: `${builtWhole ? "It is built whole, not split into phases" : allBuiltWords(closed, cancelled)}${auditsDoneWords(audits)}.` });
        at = { at: "merge", status: "needs_you" };
      } else {
        nextStep = known("Needs you", needsWords);
        // The run's record says how far it got; the step it stopped before is the track's next (AC-PATH-03).
        // With the plan read, only a count the record settles places it; without one nothing is highlighted (AC-PATH-03).
        if (begun) { requirementsDone = recordedDone(begun); if (requirementsDone !== undefined || !method.plan || buildFrom) at = { at: "frontier", status: "next" }; }
      }
    } else if (behindOnly) nextStep = known("Next step", `Bring your local ${shared} up to date to open it.`);
    else if (!shared && !begun) nextStep = known("Next step", "Run git remote set-head origin --auto, so Kiln can tell this repository's shared branch.");
    // A live run says what it is on; one that isn't working, before its build, is weighed against the repository's evidence like work done by hand (AC-NEXT-03).
    // One stopped before a phase someone has since closed by hand, or cancelled, skips it on resume, so the build's own next step is named instead.
    else if (state?.kind === "unconfirmed" && probe?.line?.unconfirmed) {
      nextStep = checkingSession(probe.line.unconfirmed);
      requirementsDone = begun ? recordedDone(begun) : undefined;
      if (requirementsDone !== undefined || !method.plan || buildFrom) at = { at: "frontier", status: "next" };
    } else if (probe?.line && (probe.line.working || buildFrom && !outside && !lineEvidence.pending && !auditsUnread && !followingLeaf(probe.line, leaves).gone)) {
      nextStep = liveNext(probe.line, placed.state, leaves, stand);
      requirementsDone = begun ? recordedDone(begun) : undefined;
      at = liveAt(probe.line, nextStep, { leaves, building: buildFrom, done: requirementsDone });
    } else if (outside && buildFrom) {
      nextStep = known("Next session runs", outside.title, { skill: outside.skill, detail: builtCount });
    } else if ((lineEvidence.pending || auditsUnread) && buildFrom) {
      nextStep = checking(builtCount);
    } else if (buildFrom && !phased && !builtWhole) {
      // The requirements finished with no phase plan and the PRD not built: the method builds it whole next, and runs no audit after (AC-NEXT-02, AC-PATH-09).
      nextStep = known("Next session runs", "Build the whole PRD", { skill: BUILD_SKILL });
      at = { at: "build", status: "next" };
    } else if (buildFrom) {
      const first = leaves.find(leaf => !leaf.closed);
      const audit = audits.delivery.status === "to_come" ? DELIVERY_AUDIT : audits.test.status === "to_come" ? TEST_AUDIT : undefined;
      nextStep = first ? known("Next session runs", phaseStep(leaves, first), { skill: BUILD_SKILL, detail: builtCount })
        : audit ? known("Next session runs", audit.title, { skill: audit.skill, detail: builtCount })
        : begun && !begun.completedAt ? known("Next step", deliveryEnabled(begun) ? DELIVERY_TITLE : PR_TITLE, { detail: builtCount })
        : base ? known("Next step", mergeStep(readName, base), { detail: builtCount }) : unknown("Kiln can't tell where this build merges.", builtCount);
      const where: TrackAt | undefined = first ? { phase: first.id } : audit ? (audit === DELIVERY_AUDIT ? "delivery_audit" : "test_audit") : begun && !begun.completedAt || base ? "merge" : undefined;
      if (where) at = { at: where, status: "next" };
    } else {
      const answer = await requirementsNext({ record: begun, folder, names, cancelled: cancelledNames, tip: evidenceTip, dirty: fromWorktree && await worktreeChanged(worktree!, directory), evidence: lineEvidence, leaves });
      nextStep = answer.next;
      evidenceBranch = answer.branch;
      requirementsDone = answer.done;
      if (answer.at !== undefined && nextStep.state === "known") at = { at: answer.at, status: "next" };
    }
    const lineBranch = evidenceBranch && !merged ? { name: evidenceBranch.name, marks: [...(base ? ["not_merged" as const] : []), ...(evidenceBranch.remote ? ["origin_only" as const] : [])] } : branch;
    // When its documents last changed, on the branch the line names (Kiln Home Find Your Work AC-FACTS-01); for a run, the run's branch (What a line says).
    const changedAt = evidenceBranch && !merged ? evidenceBranch.tip : runRef?.tip ?? (fromWorktree ? refOf(begun!.settings.featureBranch)?.tip : commit);
    const lastChanged = changedAt ? await lastChange(git, cwd, changedAt, directory) : undefined;
    // The requirements finished with no phase plan: the method builds it whole, so the track does too (AC-PATH-05).
    const wholeNext = !buildFrom && !leaves.length && !!method.plan && requirementsDone === method.plan.stages.length || buildFrom && !phased && !builtWhole;
    const hasDesign = names.some(file => file === "technical-design.md" || file === `${folder}-technical-design.md`);
    const track = group === "finished" ? undefined : buildTrack({
      ...(method.plan ? { stages: method.plan.stages } : {}),
      source: { done: true, ...(await fromIntake(folder, begun) ? { skill: INTAKE_SKILL } : {}) },
      requirements: { finished: buildFrom, done: buildFrom ? method.plan?.stages.length ?? 0 : requirementsDone ?? 0, ...(buildFrom || wholeNext ? { designSkipped: !hasDesign } : { reached: reachedMilestones(begun, hasDesign, phased) }),
        ...statusesOf(begun, lineEvidence, buildFrom ? method.plan?.stages.length ?? 0 : requirementsDone ?? 0, { designAbsent: (buildFrom || wholeNext) && !hasDesign, builtWhole }) },
      build: leaves.length ? { kind: "phases", leaves } : builtWhole || wholeNext ? { kind: "whole", done: builtWhole } : { kind: "placeholder" },
      // While Kiln delivers (the pull request, or its delivery), the Merge mark names that step, as the line does (AC-PATH-08).
      audits: wholeNext ? wholeBuildAudits() : audits, merge: at?.at === "merge" && nextStep?.lead === "Next step" ? nextStep.title : base ? mergeStep(readName, base) : "Merge into the shared branch", ...(at ? { next: at } : {}) });

    const finished = group === "finished" ? { build: builtWhole ? "whole" as const : "phased" as const, phases: leaves.length, ...(cancelled ? { cancelled } : {}), sharedBranch: base!,
      ...(await landingSettled({ tip: commit!, base: base!, directory, prd, phaseNames, leaves, builtWhole, record: work?.record })) } : undefined;
    const item: HomeItem = { id: homeLineId(cwd, path), repository: name, checkout: cwd, title, path, where: `${directory}/`, group, ...(summary ? { summary } : {}), ...(nextStep ? { nextStep } : {}), ...(track ? { track } : {}),
      ...(state ? { state } : {}), ...(lineBranch ? { branch: lineBranch } : {}), ...(evidenceBranch && !begun ? { startBranch: evidenceBranch.name } : holdingBranch && !begun ? { startBranch: holdingBranch.name } : {}), ...(lastChanged ? { lastChanged } : {}),
      ...(state?.kind === "working" && placed.moving ? { moving: true as const } : {}), ...(placed.goingOn ? { goingOn: placed.goingOn } : {}), ...(placed.starting ? { starting: true as const } : {}),
      ...(group === "finished" || group === "setAside" ? {} : { button: "open" as const }),
      canSetAside: !!asideFile && (group === "needsYou" || group === "idle" || group === "ready" || group === "notReady") && state?.kind !== "unreadable" && state?.kind !== "unconfirmed" && !placed.starting, canPutBack: !!asideFile && group === "setAside",
      ...(finished ? { finished } : { audits }), alsoChanges,
      ...(group === "idle" ? { why: idleWhy({ where: `${directory}/`, ...(lineBranch ? { branch: lineBranch } : {}), ...(base ? { shared: base } : {}), ...(shared ? {} : { noShared: true as const }), prdWritten: true, leaves, cancelled, builtWhole,
        ...(nextStep ? { nextStep } : {}), ...(state ? { state } : {}), roundPartWay: inProgress, ...(lastChanged ? { lastChanged } : {}) }) } : {}) };
    scan.items.push(item);
  }

  // A run from source material whose PRD isn't written yet is a line of its own (AC-GROUP-01).
  for (const work of works) {
    const record = work.record;
    if (!record.origin || record.prdDirectory || record.startedAt === undefined || record.completedAt) continue;
    const probe = await probeOf(work);
    const placed = facts({ work, record, running: record, probe, everyPhaseBuilt: false, merged: false, roundPartWay: false, path: record.origin.path, noShared: !shared });
    const group = placeWork(placed.place);
    let needsWords = "";
    let state = placed.state;
    const waits = group === "needsYou" || group === "setAside" && waitsForPerson(placed.place);
    if (waits) {
      const row = needsYouRow(placed.place);
      const stop = recordedStop(record);
      state = { kind: row, words: row === "folder_missing" ? "Folder missing" : row === "review" ? "Waiting for your review" : "Needs you" };
      needsWords = row === "folder_missing" ? `The folder Kiln set this run up in is gone. ${sentenceEnd(lastStageTitle(record) ?? documentsStand([], ""))} Open it to set the run up again.` : row === "review" ? reviewSentence(record, probe) : `${stop ? activityName(record, stop.key) : "The run"} ${stop?.ownStep ? "is committed" : "stopped"}.${stopWords(stop)}`;
    }
    const done = recordedDone(record);
    const live = !!probe.line?.working;
    const unchecked = state?.kind === "unconfirmed" ? probe.line?.unconfirmed : undefined;
    // The run's report is checked against its branch's tip and its worktree's changes before it is named (AC-NEXT-07).
    const runWorktree = record.settings.worktreePath ? expandHome(record.settings.worktreePath) : undefined;
    const dirty = !!runWorktree && existsSync(join(runWorktree, record.origin.path)) && await worktreeChanged(runWorktree, record.origin.path);
    const answer = waits || live || unchecked ? undefined : await requirementsNext({ record, folder: "", names: [], tip: refOf(record.settings.featureBranch)?.tip, dirty, evidence: {}, fact: lastStageTitle(record) ?? documentsStand([], "") });
    const nextStep = waits ? known("Needs you", needsWords) : live ? liveNext(probe.line!, state, [], lastStageTitle(record)) : unchecked ? checkingSession(unchecked) : answer!.next;
    const at: TrackInput["next"] = waits || unchecked ? (done !== undefined || !method.plan ? { at: "frontier", status: "next" } : undefined) : live ? liveAt(probe.line!, nextStep, { leaves: [], building: false, done })
      : answer?.at !== undefined && nextStep.state === "known" ? { at: answer!.at, status: "next" } : undefined;
    const track = buildTrack({ ...(method.plan ? { stages: method.plan.stages } : {}), source: { done: true, ...(hasIntakeRecord(record.origin) ? { skill: INTAKE_SKILL } : {}) },
      requirements: { finished: false, done: answer?.done ?? done ?? 0, reached: recordedMilestones(record).map(one => one.name), ...statusesOf(record, {}, answer?.done ?? done ?? 0) }, build: { kind: "placeholder" }, audits: await runAudits(record, work.directory, []),
      merge: mergeStep(record.settings.featureBranch, shared ?? record.settings.baseBranch), ...(at ? { next: at } : {}) });
    const runRef = refOf(record.settings.featureBranch);
    // A planned PRD's start path selects a row. The initiative folder holds its documents until the PRD has its own folder.
    const directory = record.origin.kind === "planned_prd" ? record.origin.initiative?.path ?? posix.dirname(record.origin.path) : record.origin.path;
    // Not merged: the run's branch holds documents its base lacks, such as a PRD drafted there before Kiln recorded its directory, or
    // changes to the source material itself (AC-BRANCH-02).
    const base = shared ?? record.settings.baseBranch;
    const baseTips = tipsOf(base);
    const notMerged = !!runRef && runRef.name !== base && baseTips.length > 0 && ((await changedDirectories(git, cwd, runRef.tip, baseTips)).length > 0
      || (await branchesHolding(git, cwd, directory, base, new Set(), refs, { only: new Set([runRef.name]), own: runRef.name })).length > 0);
    const marks: BranchMark[] = [...(notMerged ? ["not_merged" as const] : []), ...(runRef?.ref.startsWith("refs/remotes/") ? ["origin_only" as const] : [])];
    // With the run's branch gone, the first copy of its base that holds the material, then the commit it began from.
    let lastChanged: string | undefined;
    for (const tip of runRef ? [runRef.tip] : [...baseTips, record.origin.commit]) if ((lastChanged = await lastChange(git, cwd, tip, directory))) break;
    scan.items.push({ id: homeLineId(cwd, record.origin.path), repository: name, checkout: cwd, title: record.origin.title, path: record.origin.path, where: `${directory}/`, group, nextStep, track,
      ...(record.origin.kind !== "prd" ? { kind: record.origin.kind } : {}),
      ...(state ? { state } : {}), ...(lastChanged ? { lastChanged } : {}), branch: { name: record.settings.featureBranch, marks },
      ...(state?.kind === "working" && placed.moving ? { moving: true as const } : {}), ...(placed.goingOn ? { goingOn: placed.goingOn } : {}), ...(placed.starting ? { starting: true as const } : {}),
      ...(group === "setAside" ? {} : { button: "open" as const }),
      canSetAside: !!asideFile && (group === "needsYou" || group === "idle") && state?.kind !== "unreadable" && state?.kind !== "unconfirmed" && !placed.starting, canPutBack: !!asideFile && group === "setAside", alsoChanges: [],
      ...(group === "idle" ? { why: idleWhy({ where: `${directory}/`, branch: { name: record.settings.featureBranch, marks }, ...(shared ?? record.settings.baseBranch ? { shared: shared ?? record.settings.baseBranch } : {}), ...(shared ? {} : { noShared: true as const }),
        prdWritten: false, leaves: [], cancelled: 0, builtWhole: false, nextStep, ...(state ? { state } : {}), roundPartWay: false, startedFrom: `${directory}/`, ...(lastChanged ? { lastChanged } : {}) }) } : {}) });
  }
  scan.items.sort(newestFirst);
  return scan;

  /**
   * Source material's next step (AC-NEXT-02 first row, AC-NEXT-06): ready material names the plan's first stage; material one
   * step from ready names the intake session when writing the record is the step, else the person's step in today's words.
   */
  function sourceNext(where: "ready" | "notReady", sentence: string): NextStep {
    // Material only on origin waits for the person to bring their copy up to date before the intake session can run.
    if (where === "notReady") return /intake record isn't written yet/.test(sentence) && !/Bring your local/.test(sentence) ? known("Next session runs", "Write the intake record", { skill: INTAKE_SKILL, detail: sentence }) : known("Next step", sentence);
    const first = method.plan?.stages[0];
    if (first) return known("Next session runs", first.title, { skill: first.skill });
    return method.status === "reading" ? checking("Source material ready") : unknown("Kiln couldn't read the installed method's plan.", "Source material ready");
  }

  /**
   * A live run's next step (AC-NEXT-04): working, what it is on and what follows; waiting for a usage limit, the step the wait
   * interrupted. A run that isn't working names what it runs next, by the run's own words where it gives no skill (an older Kiln).
   */
  function liveNext(line: NonNullable<RunProbe["line"]>, state: HomeItem["state"], leaves: readonly PlannedPhase[] = [], fact?: string): NextStep {
    // A run that names its steps and leaves the following one out leaves it out because it isn't certain (AC-NEXT-07); only an older Kiln's line falls back to its words.
    const namesSteps = !!line.current || !!line.following;
    // A phase is named with its title and place in the plan, as the build's next step is (AC-NEXT-02, third row). A phase closed by hand
    // or cancelled, since the run recorded its plan is skipped when the run reaches it, as the engine skips it: the first phase still
    // open follows, or nothing (AC-NEXT-03, AC-READ-01).
    const recorded = followingLeaf(line, leaves);
    const on = line.current?.skill === BUILD_SKILL ? line.current.title.match(/^Phase\s+([^\s:]+)/i)?.[1] : undefined;
    const leaf = recorded.gone ? leaves.find(one => !one.closed && one.id !== on) : recorded.leaf;
    const following = recorded.gone ? (leaf ? { title: `Phase ${leaf.id}`, skill: BUILD_SKILL } : undefined) : line.following;
    const then: { title: string; skill?: string } | undefined = following ? { title: leaf ? phaseStep(leaves, leaf) : following.title, ...(following.skill ? { skill: following.skill } : {}) } : line.next && !namesSteps ? { title: capital(line.next) } : undefined;
    if (line.working) {
      const lead = state?.kind === "usage_limit" || line.limit ? "Waiting for usage" as const : "Running now" as const;
      return known(lead, line.current?.title ?? line.doing?.text ?? "Working", { skill: line.current?.skill, then });
    }
    if (then) return then.skill ? known("Next session runs", then.title, { skill: then.skill }) : known("Next step", then.title);
    return unknown("Its run doesn't say what it runs next.", fact);
  }

  /**
   * The phase of the plan a live run's line names as the step that follows, by its id, and whether it is gone from the work left:
   * closed, or no longer among the plan's eligible leaves, as a cancelled phase isn't.
   */
  function followingLeaf(line: NonNullable<RunProbe["line"]>, leaves: readonly PlannedPhase[]): { leaf?: PlannedPhase; gone: boolean } {
    const id = line.following?.skill === BUILD_SKILL ? line.following.title.match(/^Phase\s+([^\s:]+)/i)?.[1] : undefined;
    if (!id || !leaves.length) return { gone: false };
    const leaf = leaves.find(one => one.id === id);
    return { ...(leaf ? { leaf } : {}), gone: !leaf || !!leaf.closed };
  }

  /**
   * A requirements stage's next step (AC-NEXT-02 second row, AC-NEXT-03, AC-NEXT-07): what the run recorded, or, with the plan's
   * bindings, what the repository shows, whichever is further on; with neither reliable, unknown with the last fact established.
   * The history read is cached by the commit it reads: a deferred scan leaves the line Checking and queues the read (AC-NEXT-08).
   */
  async function requirementsNext(input: { record: PrdRecord | undefined; folder: string; names: string[]; cancelled?: string[]; tip: string | undefined; dirty: boolean; evidence: LineEvidence; leaves?: readonly PlannedPhase[]; fact?: string }): Promise<{ next: NextStep; branch?: EvidenceBranch; at?: TrackAt; done?: number }> {
    const { record, folder, names } = input;
    const plan = method.plan;
    // How many of the plan's stages the run's record shows done, for the track (AC-PATH-03).
    const recorded = record ? recordedDone(record) : undefined;
    const counted = recorded !== undefined ? { done: recorded } : {};
    const fallbackFact = input.fact ?? (record ? lastStageTitle(record) ?? documentsStand(names, folder, input.cancelled) : documentsStand(names, folder, input.cancelled));
    const fromRecord = recordedStep(record, plan, input.tip, input.dirty);
    if (method.status === "reading" && !plan || input.evidence.pending) return { next: checking(fallbackFact), ...counted };
    const evidence = input.evidence.evidence;
    const fromEvidence = evidence ? answerStep(evidence.answer, plan!, input.leaves ?? []) : undefined;
    // The further on of the two, by the plan's order; the run's own record where the repository shows nothing it doesn't.
    const order = (step: { index?: number } | undefined) => step?.index ?? -1;
    const stages = plan?.stages.length ?? 0;
    // The track's highlight: a stage of the plan by its index, or the build once the requirements are finished; a route to a skill outside the plan has no piece.
    const atOf = (index: number | undefined): { at?: TrackAt } => index === undefined || index > stages ? {} : index === stages ? { at: "build" } : { at: { requirement: index } };
    const recordNext = fromRecord && "next" in fromRecord ? fromRecord : undefined;
    const evidenceNext = fromEvidence && "next" in fromEvidence ? fromEvidence : undefined;
    // The run's report stands where the repository shows nothing past it; where the evidence names no step, only while the report
    // still covers the copy read: its last pushed commit is the tip, with nothing changed on disk (AC-NEXT-07).
    const recordStands = !!recordNext && (!plan || (evidenceNext ? order(recordNext) >= order(evidenceNext) : (evidence?.answer.done ?? 0) <= order(recordNext) && reportCovers(record!, input.tip, input.dirty)));
    if (recordStands) return { next: recordNext!.next, ...atOf(recordNext!.index), ...(recordNext!.index !== undefined ? { done: recordNext!.index } : counted) };
    if (evidenceNext) return { next: evidenceNext.next, ...(evidence?.branch ? { branch: evidence.branch } : {}), ...(evidenceNext.at ? { at: evidenceNext.at } : atOf(evidenceNext.index)), done: Math.max(evidence!.answer.done ?? 0, recorded ?? 0) };
    const fact = evidence?.answer.fact ?? fallbackFact;
    const reason = fromRecord && "reason" in fromRecord ? fromRecord.reason : evidence?.answer.kind === "unknown" ? evidence.answer.reason
      : recordNext ? (reportAnchor(record!) ? "The work changed after the run last reported what runs next." : "Nothing the run recorded ties its report to the history Kiln reads.")
      : !plan ? "Kiln couldn't read the installed method's plan." : "Kiln hasn't read how the installed method's stages show in a repository.";
    const shown = Math.max(evidence?.answer.done ?? 0, recorded ?? 0);
    return { next: unknown(reason, fact), ...(shown ? { done: shown } : {}) };
  }

  /**
   * The repository's evidence for a line's copy (AC-NEXT-03, AC-NEXT-08), read once per copy and every branch tip it may weigh. A
   * deferred scan leaves it pending and queues the read; none without the plan's bindings or a commit to read.
   */
  async function evidenceFor(input: { directory: string; folder: string; names: string[]; tip: string | undefined; held: HoldingBranch[] | undefined; ownCopy: boolean; worktree?: string }): Promise<LineEvidence> {
    const plan = method.plan;
    if (!plan?.bindings || !input.tip) return {};
    // Keyed by everything the read looks at: the files the copy holds, their content where the copy is a worktree, and every branch tip it may weigh.
    const tips = input.ownCopy ? "" : everyTip;
    const onDisk = input.worktree ? createHash("sha256").update(filesOnDisk(join(input.worktree, input.directory)).join("\0")).digest("hex") : "";
    const key = `evidence\0${input.ownCopy}\0${cwd}\0${input.tip}\0${input.directory}\0${input.names.join("/")}\0${onDisk}\0${tips}\0${JSON.stringify(plan.bindings)}\0${plan.stages.map(one => one.skill).join(",")}`;
    const read = () => evidenceAt({ plan, directory: input.directory, folder: input.folder, names: input.names, tip: input.tip!, held: input.held ?? [], ownCopy: input.ownCopy, ...(input.worktree ? { worktree: input.worktree } : {}) });
    if (isCached(key) || evidenceMode() !== "defer") return { evidence: await cached(key, read) };
    scan.checks.push(async () => { await cached(key, read); });
    return { pending: true };
  }

  /**
   * Each plan stage's status on the track, by its own record or evidence (AC-PATH-03, AC-PATH-05): done when the run's record says
   * a session ran it, by its occurrence key, the repository shows it done, or a milestone the run's record accepted is at or after
   * it; the phase plan also once a PRD is built whole. Skipped when the run's record shows it passed the stage without running it
   * (between the first stage it ran and the last it ran or accepted a milestone for, apart from a stakeholder review Kiln makes at
   * its stop under that entry's key), or the work went past it and the repository shows it not done. While the repository's evidence
   * is still being read, a stage nothing else settles stays to come. A stage behind
   * the frontier the method leaves nothing for Kiln to read of is done, the work having gone past it in the method's order. None
   * without the plan.
   */
  function statusesOf(record: PrdRecord | undefined, evidence: LineEvidence, frontier: number, more: { designAbsent?: boolean; builtWhole?: boolean } = {}): { status?: RequirementStatus[] } {
    const plan = method.plan;
    if (!plan) return {};
    const ran = ranStages(record?.requirements, plan);
    const shows = evidence.evidence?.answer.stages;
    // The stages up to the last milestone the run's record accepted, which its record says finished.
    const reached = new Set(recordedMilestones(record).map(one => one.name));
    const covered = record?.requirements?.phase === "closed" ? plan.stages.length : plan.stages.reduce((last, stage, index) => stage.reaches.some(name => reached.has(name)) ? index + 1 : last, 0);
    // A stakeholder review Kiln makes at its stop runs as the stop's review under the plan entry's key, not as a stage: done once pushed,
    // never passed while it is being made.
    const keys = planKeys(plan.stages);
    const reviews = (record?.requirements?.stages ?? []).filter(stage => stage.task === "review");
    const reviewMade = (index: number) => reviews.some(stage => stage.key === keys[index] && stage.pushedSha);
    const reviewing = (index: number) => reviews.some(stage => stage.key === keys[index]);
    const ownMilestone = (index: number) => plan.stages[index]!.reaches.some(name => reached.has(name));
    // The run passed a stage without a session for it when it ran an earlier one and went on past it (`advanceCursor`, "Passed …").
    const firstRan = ran.size ? Math.min(...ran) : Infinity;
    const passedTo = Math.max(covered, ...[...ran].map(index => index + 1));
    const passed = (index: number) => index > firstRan && index < passedTo && !ownMilestone(index) && !reviewing(index);
    // With no technical design, a design stage no session ran was gone past without running (AC-PATH-05).
    const bars = barsOf(plan.stages);
    const bypassed = (index: number) => more.designAbsent && !ran.has(index) && "bar" in bars[index]! && bars[index].bar === 1;
    return { status: plan.stages.map((stage, index): RequirementStatus => {
      if (bypassed(index)) return "skipped";
      if (ran.has(index) || reviewMade(index) || shows?.[index] === "done" || more.builtWhole && stage.skill === PHASE_SPLIT_SKILL) return "done";
      // A stage the repository may yet show done, such as one run by hand between two of the run's sessions, waits for its read.
      if (evidence.pending) return index < covered && !passed(index) ? "done" : "to_come";
      if (passed(index)) return "skipped";
      if (index < covered) return "done";
      if (index >= frontier) return "to_come";
      return shows?.[index] === "not_done" ? "skipped" : "done";
    }) };
  }

  /** Whether a run's worktree holds changes to the PRD's folder its commits don't; a status that can't be read counts as changed. */
  async function worktreeChanged(worktree: string, directory: string): Promise<boolean> {
    const status = await runGit(git, worktree, ["status", "--porcelain", "--untracked-files=all", "--", directory]);
    return status.exitCode !== 0 || status.stdout.trim() !== "";
  }
  /**
   * Whether a run's settled audit still covers its work, as the run's own routing checks it (`auditNext`), read again only when a
   * worktree's commit or changes move: the check hashes every file the run's worktrees hold.
   */
  function auditCurrent(record: PrdRecord, stateDirectory: string): AuditCurrentness {
    return async activity => {
      const states = await Promise.all(record.repositories.map(async repo => [repo.worktreePath, await text(git, repo.worktreePath, ["rev-parse", "HEAD"]), await text(git, repo.worktreePath, ["status", "--porcelain", "--untracked-files=all"]), await text(git, repo.worktreePath, ["diff", "HEAD"])].join("\0")));
      const at = createHash("sha256").update(states.join("\0\0")).digest("hex");
      return cached(`current\0${stateDirectory}\0${activity.activityId}\0${activity.acceptedResult ?? ""}\0${activity.waivedResult ?? ""}\0${activity.countedResult ?? ""}\0${at}`, () => auditCurrentness({ record, stateDirectory, git, signal: new AbortController().signal }, activity));
    };
  }

  /**
   * A deferred scan's currentness for a started run (AC-NEXT-08). An answer already read for the run's worktree commits is shown,
   * and read again behind it, so a change on disk alone settles on the scan after; with none, the read is queued and `pending`
   * says the line waits on it, so the audit's placeholder answer never counts it done or makes the line Ready to merge.
   */
  function deferredCurrent(record: PrdRecord, stateDirectory: string): { current: AuditCurrentness; pending: () => boolean } {
    const read = auditCurrent(record, stateDirectory);
    let pending = false;
    // The worktrees' commits are read only once an audit's currentness is asked for.
    let commits: Promise<(string | undefined)[]> | undefined;
    const current: AuditCurrentness = async activity => {
      commits ??= Promise.all(record.repositories.map(repo => text(git, repo.worktreePath, ["rev-parse", "HEAD"])));
      const key = `${stateDirectory}\0${activity.activityId}\0${activity.acceptedResult ?? ""}\0${activity.waivedResult ?? ""}\0${activity.countedResult ?? ""}\0${(await commits).join(",")}`;
      const last = lastCurrent.get(key);
      // A read that fails answers that the audit no longer covers the work, as the run's own check does.
      const reread = async () => { const now = await read(activity).catch(() => ({ deliveryCurrent: false, testsCurrent: false })); if (lastCurrent.size > 1000) lastCurrent.clear(); lastCurrent.set(key, now); return now; };
      if (last) {
        scan.checks.push(async () => { const now = await reread(); return now.deliveryCurrent === last.deliveryCurrent && now.testsCurrent === last.testsCurrent ? false : undefined; });
        return last;
      }
      pending = true;
      scan.checks.push(async () => { await reread(); });
      return { deliveryCurrent: false, testsCurrent: false };
    };
    return { current, pending: () => pending };
  }

  /** The scan's `evidence` option, out of reach of the line helpers' own `input`. */
  function evidenceMode() { return scanOptions.evidence; }

  /**
   * The step a started run recorded next (AC-NEXT-07): a stage it began and didn't finish, or the stage its last accepted report
   * put next. With the plan read, its stage there; without it, only when that report still covers the copy read (its pushed
   * commit is the tip and nothing is changed on disk) and a plan saved earlier places the skill exactly once.
   */
  function recordedStep(record: PrdRecord | undefined, plan: RequirementsPlan | undefined, tip: string | undefined, dirty: boolean): { next: NextStep; index?: number } | { reason: string } | undefined {
    const requirements = record?.requirements;
    if (!requirements || requirements.phase === "closed") return undefined;
    const unfinished = requirements.stages.findLast(stage => !stage.pushedSha && stage.task === "stage");
    const standing = requirements.standing && !("unknown" in requirements.standing) ? requirements.standing : undefined;
    const step = unfinished?.expected ?? (standing?.next.kind === "requirements" || standing?.next.kind === "before_prd" ? standing.next : undefined);
    if (!step) return undefined;
    const index = plan ? occurrence(plan, requirements, unfinished?.expected ? unfinished.key : undefined, step.skill) : undefined;
    if (plan) return index !== undefined && index >= 0 ? { next: known("Next session runs", plan.stages[index]!.title, { skill: step.skill }), index } : { next: known("Next session runs", step.title, { skill: step.skill }) };
    const pushed = requirements.stages.filter(stage => stage.pushedSha).at(-1)?.pushedSha;
    // Placed only when every saved plan that holds the skill holds it once: a plan that repeats it can't say which occurrence ran.
    const holding = (method.retained ?? []).filter(one => one.stages.some(stage => stage.skill === step.skill));
    const placedOnce = holding.length > 0 && holding.every(one => one.stages.filter(stage => stage.skill === step.skill).length === 1);
    if (pushed && tip === pushed && !dirty && placedOnce) return { next: known("Next session runs", step.title, { skill: step.skill }) };
    return { reason: !pushed || tip !== pushed || dirty ? "The work changed after the run last reported what runs next." : "Kiln can't place the stage the run reported next in a method it has read." };
  }

  /**
   * Which entry of the plan a run's step is, by its occurrence key (`planKeys`), so a plan that repeats a skill names the occurrence
   * that is next: the unfinished stage's own key, else the first occurrence from the run's cursor and past every entry a session
   * ran, else the first occurrence from the cursor.
   */
  function occurrence(plan: RequirementsPlan, requirements: NonNullable<PrdRecord["requirements"]>, key: string | undefined, skill: string): number {
    const keys = planKeys(plan.stages);
    const keyed = key ? keys.indexOf(key) : -1;
    if (keyed >= 0 && plan.stages[keyed]!.skill === skill) return keyed;
    const from = Math.max(0, requirements.cursor);
    const past = Math.max(from, ...[...ranStages(requirements, plan)].map(index => index + 1));
    const beyond = plan.stages.findIndex((stage, at) => at >= past && stage.skill === skill);
    if (beyond >= 0) return beyond;
    const ahead = plan.stages.findIndex((stage, at) => at >= from && stage.skill === skill);
    return ahead >= 0 ? ahead : plan.stages.findIndex(stage => stage.skill === skill);
  }

  /** What the evidence answers, as a line's next step with its place in the plan. */
  function answerStep(answer: HandRunAnswer, plan: RequirementsPlan, leaves: readonly PlannedPhase[]): { next: NextStep; index: number; at?: TrackAt } | { reason: string } {
    if (answer.kind === "stage") { const stage = plan.stages[answer.index]!; return { next: known("Next session runs", stage.title, { skill: stage.skill, detail: answer.fact }), index: answer.index }; }
    if (answer.kind === "route") return { next: known("Next session runs", answer.skill.title, { skill: answer.skill.skill, detail: answer.fact }), index: Number.MAX_SAFE_INTEGER };
    if (answer.kind === "requirements_finished") {
      // Phase documents written by hand, such as after a run stopped with its requirements still open: the first open phase is next (AC-NEXT-02, third row).
      const first = leaves.find(leaf => !leaf.closed);
      if (first) return { next: known("Next session runs", phaseStep(leaves, first), { skill: BUILD_SKILL, detail: answer.fact }), index: plan.stages.length, at: { phase: first.id } };
      if (leaves.length) return { reason: "Every phase is built while the run still holds its requirements open." };
      return { next: known("Next session runs", "Build the whole PRD", { skill: BUILD_SKILL, detail: answer.fact }), index: plan.stages.length };
    }
    return { reason: answer.reason };
  }

  /**
   * The evidence at the copy a line reads, and at each branch that holds stage commits for the PRD beyond it, such as an empty
   * review commit on a branch whose tree is the same (technical design, "Evidence for hand-run work"): the furthest on wins.
   */
  async function evidenceAt(input: { plan: RequirementsPlan; directory: string; folder: string; names: string[]; tip: string; held: HoldingBranch[]; ownCopy?: boolean; worktree?: string }): Promise<{ answer: HandRunAnswer; branch?: EvidenceBranch }> {
    const at = async (tip: string, names: readonly string[], worktree?: string) => {
      const reader = await commitReader(git, cwd, tip, input.directory);
      if ("problem" in reader) return { answer: { kind: "unknown" as const, reason: reader.problem }, since: undefined };
      // A file's content in the copy the line reads, by its path in the PRD's folder: a header marker, or an artifact's recorded
      // source hashes. A worktree's files are read as they are on disk, committed or not; a branch's at its commit (AC-NEXT-03).
      const content = async (file: string) => worktree ? worktreeFile(worktree, input.directory, file) : showAt(git, cwd, tip, `${input.directory}/${file}`);
      return { answer: await handRunStage(input.plan, { folder: input.folder, directory: input.directory, files: names, content, commits: reader.read }), since: reader.since };
    };
    const here = await at(input.tip, input.names, input.worktree);
    const rank = (answer: HandRunAnswer) => answer.kind === "stage" ? answer.index : answer.kind === "requirements_finished" ? input.plan.stages.length : answer.kind === "route" ? Number.MAX_SAFE_INTEGER : -1;
    let best: { answer: HandRunAnswer; branch?: EvidenceBranch } = { answer: here.answer };
    if (!here.since || input.ownCopy) return best;
    for (const ref of [...refs.local.values(), ...refs.remote.values()]) {
      if (ref.tip === input.tip || ref.name === shared || sharedTips.includes(ref.tip) || runBranches.some(other => other.branch === ref.name)) continue;
      // Only a branch that descends from the PRD's first commit and holds commits the copy read lacks.
      if (!await contains(ref.tip, here.since) || await contains(input.tip, ref.tip)) continue;
      const there = await at(ref.tip, (await filesAt(git, cwd, ref.tip, input.directory)).filter(file => posix.dirname(file) === input.directory).map(file => posix.basename(file)));
      if (rank(there.answer) > rank(best.answer)) best = { answer: there.answer, branch: { name: ref.name, remote: ref.ref.startsWith("refs/remotes/"), tip: ref.tip } };
    }
    return best;
  }

  /** How many of the plan's stages a started run's record shows done, in the plan's order; unknown without the plan. */
  function recordedDone(record: PrdRecord): number | undefined {
    const plan = method.plan;
    if (!plan || !record.requirements) return undefined;
    if (record.requirements.phase === "closed") return plan.stages.length;
    const step = recordedStep(record, plan, undefined, false);
    if (step && "index" in step) return step.index;
    // No step named (a review due, an unknown standing): the stages up to the last milestone the record accepted.
    const reached = new Set(recordedMilestones(record).map(one => one.name));
    let done: number | undefined;
    plan.stages.forEach((stage, index) => { if (stage.reaches.some(name => reached.has(name))) done = index + 1; });
    return done;
  }

  /**
   * The step a live run's line highlights (AC-NEXT-04, AC-PATH-08): the step it is on, Running now or Waiting for usage, or the step
   * it runs next. A step the track has no piece for, such as Kiln's own preflight, highlights the build's first step not done as next,
   * and nothing while the requirements are under way.
   */
  function liveAt(line: NonNullable<RunProbe["line"]>, next: NextStep, context: { leaves: PlannedPhase[]; building: boolean; done: number | undefined }): TrackInput["next"] {
    if (next.state !== "known") return undefined;
    const status = next.lead === "Running now" ? "running_now" as const : next.lead === "Waiting for usage" ? "waiting_for_usage" as const : "next" as const;
    const step = line.working ? line.current : line.following;
    const where = step ? liveStepAt(step, context) : undefined;
    if (where) return { at: where, status };
    return context.building ? { at: "frontier", status: "next" } : undefined;
  }
  function liveStepAt(step: { title: string; skill?: string }, context: { leaves: PlannedPhase[]; done: number | undefined }): TrackAt | undefined {
    if (step.skill === BUILD_SKILL) {
      // "Phases 3 and 4": each phase in progress (Kiln Parallel Phases AC-PAGE-03).
      const several = step.title.match(/^Phases\s+(.+)$/i)?.[1]?.split(/,\s*|\s+and\s+/).filter(id => context.leaves.some(leaf => leaf.id === id));
      if (several?.length) return { phases: several };
      const id = step.title.match(/^Phase\s+([^\s:]+)/i)?.[1];
      return id && context.leaves.some(leaf => leaf.id === id) ? { phase: id } : step.title === "Build" ? "build" : undefined;
    }
    if (step.skill === DELIVERY_AUDIT.skill) return "delivery_audit";
    if (step.skill === TEST_AUDIT.skill) return "test_audit";
    // Kiln's own steps after the build: its pull request or delivery, and the merge it makes after delivery ("Merging").
    if (!step.skill) return [MERGE_TITLE, PR_TITLE, DELIVERY_TITLE].some(title => step.title.startsWith(title)) || step.title === "Merging" ? "merge" : undefined;
    // A requirements stage: the first occurrence of its skill from where the record has got to.
    const stages = method.plan?.stages ?? [];
    const from = context.done ?? 0;
    let index = stages.findIndex((stage, at) => at >= from && stage.skill === step.skill);
    if (index < 0) index = stages.findIndex(stage => stage.skill === step.skill);
    return index >= 0 ? { requirement: index } : undefined;
  }

  /** Whether a PRD came from an intake record: its run's origin says so, or the shared branch holds one of its name (AC-PATH-08, the Source material mark). */
  async function fromIntake(folder: string, record: PrdRecord | undefined): Promise<boolean> {
    if (record?.origin) return hasIntakeRecord(record.origin);
    if (!sharedRead) return false;
    return (await filesAt(git, cwd, sharedRead, `source-material/${folder}`)).includes(`source-material/${folder}/${folder}-requirements-intake.md`);
  }

  /** A review's Needs you sentence (AC-GROUP-02): which review, and since when when the record says. */
  function reviewSentence(record: PrdRecord | undefined, probe: RunProbe | undefined): string {
    const review = record?.requirements?.review;
    const which = review?.kind === "final" || record?.requirements?.phase === "final_review" || probe?.feature === "final_review" ? "final" : "early";
    return review?.readySince ? `The ${which} stakeholder review has been ready since ${time(review.readySince)}.` : `The ${which} stakeholder review is ready.`;
  }

  /** The facts that place a line with a record or a live run, and the state an Idle or Working now line carries (technical design, "Placing"; AC-GROUP-03, AC-GROUP-04). */
  function facts(input: { work: SavedWork | undefined; record: PrdRecord | undefined; running: PrdRecord | undefined; probe: RunProbe | undefined; everyPhaseBuilt: boolean; merged: boolean; roundPartWay: boolean; path: string; noShared: boolean; mergedFromRunBranch?: boolean; noAuditLeft?: boolean }): { place: PlaceFacts; state?: HomeItem["state"]; goingOn?: HomeItem["goingOn"]; moving: boolean; starting: boolean } {
    const { record, running } = input;
    // Opening a line moves nothing: while the run this home is starting can't answer yet, the line keeps the placing its record and files give (AC-GROUP-05).
    const startingHere = input.probe?.state === "unreadable" && !!input.work && !!starting?.(input.work);
    const probe = startingHere ? { state: "not_running" as const } : input.probe;
    const live = probe && probe.state !== "not_running" && probe.state !== "unreadable" ? probe : undefined;
    const activity = runActivity(record, probe);
    const unreadable = activity.state === "unreadable";
    const feature = live?.feature;
    const working = activity.state === "working";
    const unconfirmed = activity.state === "unconfirmed";
    const hold = pauseNowHold(record);
    // Work a restart left part-way waits for Resume Kiln, a merge's or a push's after delivery too, where the run itself is over.
    const paused = live ? live.line ? live.line.paused || live.line.words?.kind === "interrupted" : feature === "paused" : !!hold?.releasedAt;
    // A stop saved by a run that isn't running, from before its branch was merged into the shared branch, is settled by that merge; a plan push comes after the merge, so its stop still counts (AC-GROUP-01).
    const saved = !live && !!record && !hold ? recordedStop(record) : undefined;
    const settled = !!saved && input.mergedFromRunBranch && activityKeyKind(saved.key) !== "plan_push";
    const stoppedAtNeedsYou = !working && !paused && (live ? feature === "needs_you" || !!live.line?.preparation_stopped : !!saved && !settled);
    const reviewReady = live ? feature === "early_review" || feature === "final_review" : !!running && (running.requirements?.phase === "early_review" || running.requirements?.phase === "final_review");
    let folderMissing = live ? feature === "folder_missing" : false;
    if (!live && !unreadable && running?.setupCompletedAt !== undefined) {
      try { folderMissing = !checkFoldersSync(git.git, git.env, running).passed; } catch { folderMissing = false; }
    }
    // Only the merge is left: every phase built, not merged, no audit left to run, and no started run or a completed one (AC-READ-02).
    const onlyMergeLeft = !input.noShared && input.everyPhaseBuilt && !input.merged && !!input.noAuditLeft && (!record || !!record.completedAt);
    // A line whose run worked since it was set aside, such as a `kiln run` run while no home screen was open, is no longer set aside (AC-ASIDE-04).
    const asideAt = asideFile ? setAsideAt(asideFile, cwd, input.path) : undefined;
    const workedSince = !!asideAt && !!input.work && latestActivity(input.work) > asideAt;
    if (workedSince) scan.workedSinceAside.push({ checkout: cwd, path: input.path });
    const place: PlaceFacts = { unreadable, everyPhaseBuilt: input.everyPhaseBuilt, merged: !input.noShared && input.merged, working, unconfirmed, stoppedAtNeedsYou, reviewReady, onlyMergeLeft, folderMissing, roundPartWay: input.roundPartWay, setAside: !!asideAt && !workedSince };
    const held = !hold?.releasedAt ? undefined : record ? heldName(record, hold.target.activityKey) : "the activity";
    let state: HomeItem["state"];
    if (unreadable) state = { kind: "unreadable", words: "Kiln can't read its state", ...(probe?.address ? { address: probe.address } : {}) };
    else if (activity.doing) state = activity.doing;
    else if (paused && live?.line?.header) state = { kind: "paused", words: headerWords(live.line.header) };
    else if (paused && live?.line?.words) state = { kind: "paused", words: live.line.words.label };
    else if (paused) state = { kind: "paused", words: held ? `Paused in ${held}` : "Paused" };
    else if (live && feature === "not_started") state = { kind: "not_started", words: "Open, not started" };
    // A run that finished its current step and holds until the waiting home exits (technical design, "What a line says", A held line).
    else if (live?.line?.held) state = { kind: "held", words: "Step finished · ends when the home screen exits" };
    else state = { kind: "not_running", words: "Not running" };
    // Nothing moves while the run waits: a run without the status `line` waits when its feature state says so.
    return { place, state, ...(activity.goingOn ? { goingOn: activity.goingOn } : {}), moving: working && !live?.line?.limit && !(live && !live.line && feature === "waiting"), starting: startingHere };
  }

  /**
   * Where a Finished line's work reached the shared branch, and when (AC-FIN-01, AC-FIN-02; technical design, "Finding the
   * build's landing commit"). The build's anchors are the commits that first closed each built leaf, or, for a PRD built whole,
   * the commit its Closed line links when that is on the shared branch, else the commit that added the line. A plan cancelled in
   * full before any build is anchored on the change that left it with no phase to build (PHASE-002).
   */
  /**
   * A Finished line's landing, read at once by a waiting scan; a deferred scan lists the line without it and queues the walk, so
   * it holds up no other line, and a scan after it gives the date and link (AC-NEXT-08, AC-FIN-01).
   */
  async function landingSettled(input: Parameters<typeof landingFor>[0]): Promise<{ landedAt?: string; landing?: Landing; landingChecking?: true }> {
    const key = `landing-for\0${cwd}\0${input.tip}\0${input.base}\0${input.directory}\0${JSON.stringify((input.record?.deliveryHistory?.repositories ?? []).flatMap(one => one.events).map(event => [event.kind, event.commit, event.number]))}`;
    if (isCached(key) || evidenceMode() !== "defer") return cached(key, () => landingFor(input));
    scan.checks.push(async () => { await cached(key, () => landingFor(input)); });
    return { landingChecking: true };
  }

  async function landingFor(input: { tip: string; base: string; directory: string; prd: string; phaseNames: string[]; leaves: PlannedPhase[]; builtWhole: boolean; record: PrdRecord | undefined }): Promise<{ landedAt?: string; landing?: Landing }> {
    const { tip, directory } = input;
    let anchors: string[] = [];
    let subject: Landing["subject"] = "build";
    if (input.builtWhole) {
      const linked = prdClosedReference(input.prd);
      const resolved = linked ? (await text(git, cwd, ["rev-parse", "--verify", "--quiet", `${linked}^{commit}`]))?.trim() : undefined;
      const onShared = !!resolved && (await runGit(git, cwd, ["merge-base", "--is-ancestor", resolved, tip])).exitCode === 0;
      const added = onShared ? undefined : (await closuresAt(tip, directory, [`${directory}/${posix.basename(directory)}-prd.md`])).values().next().value;
      anchors = onShared ? [resolved!] : added ? [added] : [];
    } else if (input.leaves.some(leaf => leaf.closed)) {
      const first = await closuresAt(tip, directory, input.phaseNames.map(file => `${directory}/${file}`));
      anchors = input.leaves.filter(leaf => leaf.closed).map(leaf => first.get(`${directory}/${leaf.fileName}`)).filter((one): one is string => !!one);
    } else {
      subject = "cancellation";
      const at = await cancelledAt(tip, directory);
      anchors = at ? [at] : [];
    }
    if (!anchors.length) return {};
    // A run's saved delivery history can name the pull request a landing commit came by.
    const receipts: SavedReceipt[] = (input.record?.deliveryHistory?.repositories ?? []).flatMap(one => one.events).map(event => ({ kind: event.kind, commit: event.commit, ...(event.number ? { number: event.number } : {}), url: event.url }));
    const found = await cached(`landing\0${cwd}\0${tip}\0${subject}\0${anchors.join(",")}\0${receipts.map(one => `${one.kind}:${one.commit}:${one.number ?? ""}`).join(",")}`,
      () => findLanding({ git, cwd, tip, shared: input.base, anchors, subject, ...(ownGithub ? { github: ownGithub } : {}), receipts }));
    return found ? { landedAt: found.at, landing: found.landing } : {};
  }

  /**
   * The commit that first added a `**Closed:**` line to each of `paths`, in `tip`'s history oldest first. A document moved since is
   * followed to the name it was closed under, so a move of finished work is never taken for its build (Kiln Home Find Your Work AC-FINISHED-01).
   */
  function closuresAt(tip: string, directory: string, paths: string[]): Promise<Map<string, string>> {
    return cached(`closures\0${cwd}\0${tip}\0${directory}\0${paths.join(",")}`, async () => {
      const first = await closedUnder(tip, paths);
      const found = new Map<string, string>();
      for (const path of paths) {
        if (!first.has(path) && !prdClosed(await showAt(git, cwd, tip, path))) continue;
        const closed = await closedBeforeMoves(tip, path, first.get(path));
        if (closed) found.set(path, closed);
      }
      return found;
    });
  }

  /**
   * The commit that first added a `**Closed:**` line under each of these names, whatever the documents were called before. `everyLine`
   * reads every line of history, for a name `tip` no longer has: Git otherwise follows only the line that removed it.
   */
  async function closedUnder(tip: string, paths: string[], everyLine = false): Promise<Map<string, string>> {
    const first = new Map<string, string>();
    if (!paths.length) return first;
    const out = (await text(git, cwd, ["--literal-pathspecs", "log", "--topo-order", "--reverse", ...(everyLine ? ["--full-history"] : []), "-G^\\*\\*Closed:\\*\\*", "--no-renames", "--format=%x00%H", "--name-only", tip, "--", ...paths])) ?? "";
    for (const chunk of out.split("\0").filter(Boolean)) {
      const [sha, ...files] = chunk.split("\n").map(line => line.trim()).filter(Boolean);
      for (const file of files) if (!first.has(file)) first.set(file, sha!);
    }
    return first;
  }

  /**
   * Where a document was closed, given the commit that first shows it closed under its present name: that commit, unless it only
   * moved a document already closed. With none, the document was closed under an earlier name while another branch moved it.
   */
  async function closedBeforeMoves(tip: string, path: string, closed: string | undefined): Promise<string | undefined> {
    const seen = new Set([path]);
    let goneAtTip = false;
    for (;;) {
      // An edit to a closed document, such as its line's link: it was closed under an earlier name, or in a merge commit itself.
      if (closed && prdClosed(await showAt(git, cwd, `${closed}^`, path))) closed = undefined;
      const moved = closed ?? (await text(git, cwd, ["--literal-pathspecs", "log", "--topo-order", "--reverse", ...(goneAtTip ? ["--full-history"] : []), "--diff-filter=A", "--no-renames", "--format=%H", tip, "--", path]))?.split("\n")[0];
      const from = moved ? (await movedIn(moved)).get(path) : undefined;
      if (!from || seen.has(from)) return closed ?? closedInMerge(tip, path);
      // The commit that moved it also closed it: the copy it moved was still open.
      if (closed && !prdClosed(await showAt(git, cwd, `${closed}^`, from))) return closed;
      seen.add(from);
      if (closed) { tip = `${closed}^`; goneAtTip = false; } else goneAtTip = true;
      path = from;
      closed = (await closedUnder(tip, [path], goneAtTip)).get(path);
    }
  }

  /** The first merge commit that closed a document none of its parents had closed, as one finished while merging is. */
  async function closedInMerge(tip: string, path: string): Promise<string | undefined> {
    for (const line of ((await text(git, cwd, ["--literal-pathspecs", "log", "--topo-order", "--reverse", "--merges", "--full-history", "--format=%H %P", tip, "--", path])) ?? "").split("\n").filter(Boolean)) {
      const [merge, ...parents] = line.split(" ");
      if (!prdClosed(await showAt(git, cwd, merge!, path))) continue;
      if (!(await Promise.all(parents.map(parent => showAt(git, cwd, parent, path)))).some(prdClosed)) return merge;
    }
    return undefined;
  }

  /** The files a commit moved, each by its new path with the path it had in the commit's `parent`, the first unless given. */
  function movedIn(commit: string, parent = `${commit}^`): Promise<Map<string, string>> {
    return cached(`moved\0${cwd}\0${commit}\0${parent}`, async () => {
      const fields = ((await text(git, cwd, ["diff-tree", "-r", "-z", "-M", "--diff-filter=R", "--name-status", parent, commit])) ?? "").split("\0").filter(Boolean);
      const moved = new Map<string, string>();
      for (let index = 0; index + 2 < fields.length; index += 3) moved.set(fields[index + 2]!, fields[index + 1]!);
      return moved;
    });
  }

  /** Whether the plan in a folder at a commit reads with no phase to build. */
  async function cancelledWhole(commit: string, directory: string): Promise<boolean> {
    const files = [...(await blobsAt(git, cwd, commit, directory)).keys()].filter(isPhaseFileName);
    if (!files.length) return false;
    const plan = readPhasePlan(await Promise.all(files.map(async fileName => ({ fileName, markdown: await showAt(git, cwd, commit, `${directory}/${fileName}`) }))));
    return !plan.problems.length && !leavesOf(plan).length;
  }

  /**
   * The change that left a plan cancelled in full with no phase to build, which is the plan's first snapshot when it was recorded
   * with every phase cancelled (PHASE-002). The walk goes from each commit to the parent that already held the plan cancelled, so a
   * later merge of an older branch is passed over, and follows the folder to the name it had before a move (Kiln Home Find Your Work
   * AC-FINISHED-01).
   */
  function cancelledAt(tip: string, directory: string): Promise<string | undefined> {
    return cached(`cancelled\0${cwd}\0${tip}\0${directory}`, async () => {
      let from = tip;
      let folder = directory;
      for (;;) {
        const changed = await cancelledUnder(from, folder);
        if (!changed) return undefined;
        const before = await cancelledBeforeMove(changed, folder);
        if (!before) return changed;
        from = before.commit;
        folder = before.folder;
      }
    });
  }

  /** The commit that first held the plan cancelled in full under this folder's name, along the line that leads to `tip`. */
  async function cancelledUnder(tip: string, directory: string): Promise<string | undefined> {
    // Every commit that changed the folder, with its parents among them; a merge is kept only where it joined different histories of it.
    const lines = ((await text(git, cwd, ["--literal-pathspecs", "rev-list", "--topo-order", "--full-history", "--simplify-merges", "--parents", tip, "--", `${directory}/`])) ?? "").split("\n").filter(Boolean).map(line => line.split(" "));
    const parents = new Map(lines.map(([sha, ...rest]) => [sha!, rest]));
    let at = lines[0]?.[0];
    if (!at || !await cancelledWhole(at, directory)) return undefined;
    for (;;) {
      let earlier: string | undefined;
      for (const parent of parents.get(at) ?? []) if (await cancelledWhole(parent, directory)) { earlier = parent; break; }
      if (!earlier) return at;
      at = earlier;
    }
  }

  /** The folder a commit moved an already cancelled plan from, and the parent that held it there. */
  async function cancelledBeforeMove(commit: string, directory: string): Promise<{ commit: string; folder: string } | undefined> {
    for (const parent of ((await text(git, cwd, ["rev-parse", `${commit}^@`])) ?? "").split("\n").filter(Boolean)) {
      const folders = new Set([...await movedIn(commit, parent)].filter(([path]) => posix.dirname(path) === directory && isPhaseFileName(posix.basename(path))).map(([, earlier]) => posix.dirname(earlier)));
      for (const folder of folders) if (folder !== directory && await cancelledWhole(parent, folder)) return { commit: parent, folder };
    }
    return undefined;
  }
}

/**
 * When a run last worked, as an ISO time: the latest of its start, setup, completion, each
 * activity's latest session run's start, stops, waits and finishes, and its requirements stages. "" when it never has.
 */
export function latestActivity(work: SavedWork): string {
  const record = work.record;
  const times: (string | undefined)[] = [record.startedAt, record.setupCompletedAt, record.completedAt, ...(record.requirements?.stages.map(stage => stage.startedAt) ?? [])];
  for (const [key, facts] of Object.entries(record.phases)) {
    times.push(facts.doneAt, facts.stop?.at, facts.wait?.since);
    const latest = facts.sessionIds.at(-1);
    if (!latest) continue;
    // A run's start is work begun; its end isn't, since opening a run without Start can record one.
    times.push(readSessionRecord(work.directory, key, latest)?.runs.at(-1)?.startedAt);
  }
  return times.filter((one): one is string => !!one).map(one => new Date(one).toISOString()).sort().at(-1) ?? "";
}

/**
 * A Ready to merge line's count of built phases, cancelled ones apart (AC-READ-01).
 *
 *   allBuiltWords(11, 1)  // "All 11 phases are built, 1 cancelled"
 *   allBuiltWords(0, 2)   // "Its 2 phases are cancelled"
 */
export function allBuiltWords(built: number, cancelled: number): string {
  const also = cancelled ? `, ${cancelled} cancelled` : "";
  if (built === 0) return cancelled === 1 ? "Its 1 phase is cancelled" : `Its ${cancelled} phases are cancelled`;
  return `${built === 1 ? "Its 1 phase is built" : `All ${built} phases are built`}${also}`;
}

/** A line's repository evidence: read, or still being read by a deferred scan. */
type LineEvidence = { evidence?: { answer: HandRunAnswer; branch?: EvidenceBranch }; pending?: true };
/** The further copy a line's next step was read from: its branch, whether only origin's copy of that branch holds it, and the commit read. */
interface EvidenceBranch { name: string; remote: boolean; tip: string }

/**
 * Whether a run's last report still covers the copy read, with nothing changed on disk (AC-NEXT-07): the tip is its last pushed
 * commit or, before it pushed any, the commit it started from, so nobody has committed since. A run with neither has nothing
 * tying its report to the history read, and covers nothing.
 */
function reportCovers(record: PrdRecord, tip: string | undefined, dirty: boolean): boolean {
  const anchor = reportAnchor(record);
  return !dirty && !!anchor && tip === anchor;
}
/** The commit a run's report was made at: its last pushed stage's, else where the run began in the PRD's repository. */
function reportAnchor(record: PrdRecord): string | undefined {
  const pushed = record.requirements?.stages.filter(stage => stage.pushedSha).at(-1)?.pushedSha;
  const own = record.repositories.find(entry => entry.kind === "prd");
  return pushed ?? own?.runStartCommit ?? own?.baseCommit ?? record.origin?.commit;
}

/** Every file under a folder, at any depth, with its size and modification time: what changes when one is edited, uncommitted or not. */
function filesOnDisk(folder: string, prefix = ""): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return filesOnDisk(path, `${prefix}${entry.name}/`);
    const stat = statSync(path);
    return [`${prefix}${entry.name}:${stat.size}:${stat.mtimeMs}`];
  });
}

/** A file in a worktree's PRD folder as it is on disk, or "" when it isn't there, as `showAt` reads a missing one. */
function worktreeFile(worktree: string, directory: string, file: string): string {
  const path = join(worktree, directory, file);
  return existsSync(path) && statSync(path).isFile() ? readFileSync(path, "utf8") : "";
}

/**
 * The plan stages a run's record shows a session ran, by occurrence key (technical design, "Evidence for hand-run work"): each
 * pushed stage session's own entry, and each other skill it ran at that skill's first occurrence from there not already counted.
 */
function ranStages(requirements: PrdRecord["requirements"], plan: Pick<RequirementsPlan, "stages">): Set<number> {
  const out = new Set<number>();
  const keys = planKeys(plan.stages);
  for (const stage of requirements?.stages ?? []) {
    if (stage.task !== "stage" || !stage.pushedSha) continue;
    const own = keys.indexOf(stage.key);
    const ownRan = own >= 0 && (!stage.ran.length || stage.ran.some(one => one.skill === plan.stages[own]!.skill));
    if (ownRan) out.add(own);
    for (const one of stage.ran) {
      if (ownRan && one.skill === plan.stages[own]!.skill) continue;
      const at = plan.stages.findIndex((entry, index) => index >= Math.max(own, 0) && entry.skill === one.skill && !out.has(index));
      if (at >= 0) out.add(at);
    }
  }
  return out;
}

/** Whether the source material a run started from holds an intake record, alone or beside a brief, which Kiln reads the brief from first (AC-PATH-08). */
function hasIntakeRecord(origin: RequirementsOrigin): boolean {
  return origin.kind === "intake" || origin.files.includes(`${origin.path}/${basename(origin.path)}-requirements-intake.md`);
}

/** Whether the work has reached its build: its requirements closed, a phase built or begun, or the PRD built whole (AC-PATH-03). */
function buildReached(input: { record: PrdRecord | undefined; leaves: PlannedPhase[]; builtWhole: boolean }): boolean {
  const { record, leaves, builtWhole } = input;
  const phaseStarted = !!record && Object.entries(record.phases).some(([key, facts]) => activityKeyKind(key) === "phase" && (facts.sessionIds.length > 0 || !!facts.doneAt));
  return record?.requirements?.phase === "closed" || leaves.some(leaf => leaf.closed) || builtWhole || phaseStarted;
}

/** A line found for source material, before it is placed. */
interface SourceDraft { path: string; title: string; where: string; summary?: string; unstartable?: Unstartable; /** A branch holding the material, whose local and origin copies date it. */ changedOn?: string; /** The worktree the material was found in, where no shared branch is known. */ foundIn?: string; /** The files the line is listed from, where they aren't `sourceName` alone: those Git ignores date it by their own times. */ listedFrom?: string[]; /** The file or received folder that identifies which copies hold the material. */ sourceName?: string; kind?: HomeKind; sentence: string; marks?: BranchMark[]; branchName?: string; buildWaitsFor?: string[]; /** Why it is in its group, given while it isn't set aside (AC-WHY-04). */ why?: LineWhy }

const worktreePathsOf = (listed: Awaited<ReturnType<typeof listWorktrees>>, cwd: string) => listed.ok ? listed.worktrees.map(one => one.path) : [cwd];

/** The repositories a scope covers: the one it was run in, or each repository directly inside a folder that isn't one (AC-HOME-08, AC-HOME-09). */
export function repositoriesIn(folder: string): { name: string; path: string }[] {
  const found: { name: string; path: string }[] = [];
  for (const entry of readdirSync(folder)) {
    const path = join(folder, entry);
    try { if (statSync(path).isDirectory() && existsSync(join(path, ".git"))) found.push({ name: basename(path), path }); } catch { /* Unreadable: skipped. */ }
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}
