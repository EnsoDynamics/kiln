import { writtenDirectory } from "./requirements/run-path.js";
import { activityKeyKind, MERGE_KEY } from "./state/activity-keys.js";
import { developmentDeliverySummary } from "./state/development-delivery.js";
// What `kiln run` prints for a feature already underway (PRD AC-START-09; assumptions UI-010
// item 5): the summary line, saying where Kiln left the feature, and the ● line, saying what
// it does next. Every part comes from Kiln's own record and checks, never a guessed cause.

import { CHECK_NAMES } from "./engine/checks.js";
import { awaitingMergeText } from "./engine/awaiting-merge.js";
import { openAfterDeliveryKey, openMerge, openPlanPush } from "./engine/delivery-reading.js";
import { addedSentence, commandPurpose, notReadLine, offersContinue, uncommittedLine } from "./engine/new-phases-wording.js";
import type { CompletedPlanCheck } from "./engine/completed-plan-discovery.js";
import type { Engine, UnderwayDecision } from "./engine/engine.js";
import type { FolderMissingView } from "./engine/folder-facts.js";
import { recordedLeaves } from "./engine/plan-reading.js";
import { PR_PHASE_KEY } from "./state/records.js";
import { samePull } from "./engine/run-state.js";
import { buildSnapshot, closedLeaf, headerOf } from "./engine/snapshot.js";
import { headerNames, headerText } from "./engine/parallel-view.js";
import { resetClock, type TerminalColors } from "./terminal-output.js";

const phaseName = (key: string, engine?: Engine) => (engine && activityKeyKind(key) === "requirements" ? engine.stageName(key) : key === PR_PHASE_KEY ? "the pull request" : key === MERGE_KEY ? "the merge session" : activityKeyKind(key) === "plan_push" ? "the push session" : engine?.auditActivity(key) ? engine.titleOf(key).toLowerCase() : activityKeyKind(key) === "preflight" ? "the preflight" : activityKeyKind(key) === "run" ? "the run" : `phase ${key}`);
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Where Kiln left the feature, read from its record before any check runs: "phase 2b was
 * interrupted", "phase 2b needs you", "phase 2b is waiting for usage", "paused before phase 3",
 * "phase 3 is next" or "complete".
 */
export function whereItStands(engine: Engine): string {
  // While phases run side by side it says what the run's header says (Kiln Parallel Phases AC-PAGE-03).
  const header = engine.currentlyComplete ? undefined : headerOf(engine);
  if (!header) return standsAlone(engine);
  const stoppedAt = header.state?.runStop?.stoppedAt ?? header.state?.stoppedAt;
  return headerText(header, header.state ? "" : standsAlone(engine), stoppedAt === undefined ? undefined : resetClock(new Date(stoppedAt), engine.clock()));
}

/** The run's header as one clause, for a run at a review or past its build: "needs you · merge #118", "merged". */
function headerClause(engine: Engine): string {
  const header = buildSnapshot(engine).header!;
  const text = header.beside?.label === "Waiting for you" ? `${header.words} · ${header.beside.value.charAt(0).toLowerCase()}${header.beside.value.slice(1)}` : header.words;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function standsAlone(engine: Engine): string {
  const { record } = engine;
  if (engine.currentlyComplete || engine.reviewStop) return headerClause(engine);
  if (record.completedAt && record.developmentAuthorization?.enabled && !openAfterDeliveryKey(record)) return "previously complete; current delivery is being reconciled";
  const waiting = engine.waitingPhaseKey();
  if (waiting !== undefined) return `${phaseName(engine.judgedId(waiting), engine)} is waiting for usage`;
  // Pause now reads as pausing or paused, never needs you (Kiln Pause Now AC-PAUSE-03, AC-PAUSE-05).
  const pause = engine.pauseNowPhase();
  if (pause) return `${pause.phase === "paused" ? "paused in" : "pausing in"} ${phaseName(engine.judgedId(pause.key), engine)}`;
  const stopped = engine.stoppedPhaseKey();
  if (stopped !== undefined) return `${phaseName(engine.judgedId(stopped), engine)} needs you`;
  for (const [key, facts] of Object.entries(record.phases)) {
    if (!engine.isPhaseDone(key) && facts.stop === undefined && engine.cutOff(key)) {
      return `${phaseName(engine.judgedId(key), engine)} was interrupted`;
    }
  }
  if (openMerge(record)) return "the merge session is next";
  const push = openPlanPush(record);
  if (push) return push.doneAt ? "the plan is pushed; checking for new phases" : "the push session is next";
  // Before the build, what comes next is a requirements stage, by its number.
  const next = engine.requirementsOpen ? "req-next" : engine.nextKeyFromRecordedPlan();
  if (record.pause.activeSince !== undefined) return `paused before ${phaseName(next, engine)}`;
  return `${phaseName(next, engine)} is next`;
}

/** `Customer returns  ·  2 of 5 phases done  ·  phase 2b was interrupted` */
export function formatSummaryLine(engine: Engine, colors: TerminalColors): string {
  const leaves = recordedLeaves(engine.record.plan ?? []);
  const done = leaves.filter(leaf => closedLeaf(engine, leaf) && (!engine.record.developmentAuthorization?.enabled || !engine.record.phases[leaf.id]?.stop && !engine.record.phases[leaf.id]?.wait && engine.current?.phaseKey !== leaf.id)).length;
  return engine.paths.featureName + colors.grey(`  ·  ${done} of ${leaves.length} phases done  ·  ${whereItStands(engine)}`);
}

/** "Pull request #218 is ready for review.", or with several, each by repository. */
function pullRequestsReady(pulls: { repository: string; number: number }[], label: (name: string) => string): string {
  if (pulls.length <= 1) return `Pull request #${pulls[0]?.number ?? "?"} is ready for review.`;
  return `Pull requests ${pulls.map((pull) => `${label(pull.repository)} #${pull.number}`).join(" · ")} are ready for review.`;
}

/** What needs the person while phases are in progress, as a sentence: "Phases 3 and 4 need you.", "Needs you: billing needs a decision." */
function needsPerson(engine: Engine): string | undefined {
  const state = headerOf(engine)?.state;
  if (state?.kind !== "needs_you") return undefined;
  const { runStop } = state;
  if (runStop) return `Needs you: ${runStop.title.charAt(0).toLowerCase()}${runStop.title.slice(1)}.`;
  return `${capitalized(headerNames(state))} ${state.phases.length + (state.preflight ? 1 : 0) > 1 ? "need" : "needs"} you.`;
}

/** Whether a stop before new work is the feature branch's, rather than the phase plan's. */
const branchStop = (engine: Engine, key: string): boolean =>
  engine.record.phases[key]?.stop?.checks.some(check => !check.passed && check.name === CHECK_NAMES.featureBranch) ?? false;

/**
 * The ● line: what Kiln does next, then "Opened <address>" with no closing period, as drawn.
 * With no address (the browser couldn't be opened) it ends at what Kiln does next.
 *
 *   ● Phase 2b is done, finished by you. Starting phase 3, Returns dashboard. Opened http://127.0.0.1:4700/customer-returns
 */
export function formatDecisionLine(decision: UnderwayDecision, engine: Engine, colors: TerminalColors, openedAddress?: string): string {
  const titled = (key: string) => `${phaseName(key)}, ${engine.titleOf(key)}`;
  let text: string;
  switch (decision.kind) {
    case "start_audit": text = `Starting ${decision.name}.`; break;
    case "start_stage":
      text = "Ready to run the next requirements stage.";
      if (!engine.restartReview) return text;
      break;
    case "requirements_review": return `Needs you: the ${decision.review} stakeholder review is ready.`;
    case "start_phase":
      text = `Starting ${titled(decision.phaseId)}.`;
      break;
    case "start_pull_request":
      text = "Starting the pull-request session.";
      break;
    case "start_merge":
      text = "Starting the merge session.";
      break;
    case "start_plan_push":
      text = "Starting the session that pushes the plan.";
      break;
    case "plan_push_accepting":
      text = "The plan is pushed. Checking for new phases again before starting the build.";
      break;
    case "needs_you": {
      const judged = engine.judgedId(decision.phaseKey);
      const pause = engine.pauseNowPhase();
      const activity = phaseName(judged, engine);
      text = pause?.key === decision.phaseKey
        ? pause.phase === "paused" ? `Paused in ${activity}. Press Resume ${activity} to go on.` : `${capitalized(activity)} is pausing. Kiln finishes the pause on its own.`
        : `${capitalized(activity)} ${decision.again ? "still needs you" : "needs you"}.`;
      break;
    }
    case "plan_stop":
      text = `${activityKeyKind(decision.phaseKey) === "run" ? "Nothing new starts" : `${capitalized(phaseName(decision.phaseKey, engine))} hasn’t started`}: ${branchStop(engine, decision.phaseKey) ? "the feature branch isn’t current" : "the phase plan doesn’t read"}.`;
      break;
    case "paused": {
      // Before the build, what the pause is before is a requirements stage (Kiln Follow Your Run UI AC-JOURNEY-04).
      const next = phaseName(engine.requirementsOpen ? "req-next" : decision.beforePhaseKey, engine);
      text = `Paused before ${next}. Press Resume in Kiln to go on.`;
      break;
    }
    case "complete": {
      // A pull request that still waits, or was closed without merging, is the person's, whatever else is known of the finished run (Kiln Follow Your Run UI AC-JOURNEY-04).
      const { header } = buildSnapshot(engine);
      const waits = header!.words === "Needs you" ? `Needs you${header!.beside ? `: ${header!.beside.value.charAt(0).toLowerCase()}${header!.beside.value.slice(1)}` : ""}. ` : "";
      if (engine.record.completedPlanCheck) {
        text = waits + formatCompletedPlanCheck(engine.record.completedPlanCheck, writtenDirectory(engine.record));
        break;
      }
      // Each repository by its label (find repositories anywhere AC-FOLDER-02).
      const label = (name: string) => engine.labelOf(name);
      const open = (engine.record.pullRequests ?? []).filter(pull => !engine.record.afterDelivery?.pullRequests.some(read => samePull(pull)(read) && read.state !== "open"));
      const ready = open.length ? pullRequestsReady(open, label) : "";
      text = engine.record.developmentAuthorization?.enabled ? developmentDeliverySummary(engine.record, label) : engine.record.mergedBranches?.length
        ? `${ready ? `${ready} ` : ""}Already merged: ${engine.record.mergedBranches.map(branch => `${label(branch.repository)} into ${branch.base}`).join(" · ")}.`
        : ready || `${header!.words}.`;
      text = waits + text;
    }
      break;
    case "resume":
      text =
        decision.phaseKey === PR_PHASE_KEY
          ? `Resuming the pull-request session ${decision.sessionId.slice(0, 8)}.`
          : `Resuming ${phaseName(engine.judgedId(decision.phaseKey), engine)}’s session ${decision.sessionId.slice(0, 8)}.`;
      break;
    case "setup_failed":
      text = decision.error;
      break;
    case "folder_missing":
      text = "This run’s folder is missing; nothing has run.";
      break;
    case "check_failed":
      text = `Kiln could not check the run after it stopped waiting for an instruction: ${decision.error} Press Check again in Kiln.`;
      break;
    case "waiting": {
      const subject = decision.phaseKey === PR_PHASE_KEY ? "The pull-request session" : capitalized(phaseName(engine.judgedId(decision.phaseKey), engine));
      const reset = decision.limit.resetsAt === undefined ? "" : `, resets ${resetClock(new Date(decision.limit.resetsAt), engine.clock())}`;
      text = `${subject} is waiting for usage (${decision.limit.label}${reset}).`;
      break;
    }
  }
  // Reopened, the run waits for Resume Kiln. What needs the person is said first, as the header says it (Kiln Follow Your Run UI AC-JOURNEY-04).
  if (engine.restartReview) {
    const stopped = needsPerson(engine) ?? (decision.kind === "plan_stop" || decision.kind === "needs_you" && engine.pauseNowPhase()?.key !== decision.phaseKey ? text : undefined);
    // After Kiln stopped waiting for an instruction, only a person's Resume Kiln ends the review: --resume doesn't.
    text = `${stopped ?? "Interrupted."} Press Resume Kiln on its page to go on${stopped ? " with the rest" : ""}${engine.record.restartReviewBarrier ? "." : ", or use kiln run <path> --resume on the next launch."}`;
  }
  const doneFirst = "doneFirst" in decision ? decision.doneFirst : undefined;
  if (doneFirst) text = `${capitalized(phaseName(doneFirst.phaseId, engine))} is done${doneFirst.byPerson ? ", finished by you" : ""}. ${text}`;
  return `${colors.red("●")} ${text}${openedAddress === undefined ? "" : ` Opened ${colors.red(openedAddress)}`}`;
}

/**
 * One retained observation supplies startup and later browser-triggered terminal notices: while the
 * delivery waits, the line under the pull request (Kiln After Delivery AC-WAIT-02); otherwise one of
 * the two answers (AC-BACK-01, AC-BACK-04). Never "Plan needs reconciliation" on a finished run.
 */
export function formatCompletedPlanCheck(check: CompletedPlanCheck, prdDirectory = ""): string {
  const result = check.result;
  let text: string;
  if (check.status === "failed") text = `Could not check for new phases: ${check.errors.join(" ")}`;
  else if (check.status === "checking") text = "Checking for new phases.";
  else if (check.status === "awaiting_merge") text = awaitingMergeText(check.awaitingMerge!);
  else if (check.status === "unchanged" || !result || !offersContinue(result)) text = "No new phases found. Earlier delivery remains complete.";
  else {
    text = addedSentence(result);
    const proposal = result.proposal;
    text += check.status === "available" ? ` Run kiln continue-with-phases ${commandPurpose(result)}.` : ` Continue isn't available yet: ${(proposal?.problems ?? result.problems).join(" ")}`;
  }
  if (result && (check.status === "unchanged" || check.status === "available" || check.status === "blocked")) {
    const external = result.leaves?.filter(row => row.classification === "externally_verified" || row.classification === "externally_unverified") ?? [];
    if (external.length) text += ` Closed outside Kiln: ${external.map(row => `Phase ${row.id} · ${row.title} (${row.classification === "externally_verified" ? "completion and integration verified" : "not verified"})`).join("; ")}.`;
    for (const line of [notReadLine(result), uncommittedLine(result, prdDirectory)]) if (line) text += ` ${line}`;
  }
  if ((check.status === "failed" || check.status === "checking") && check.lastSuccessfulAt) text += ` Last successful check: ${new Date(check.lastSuccessfulAt).toLocaleString()}.`;
  return text;
}

/** The saved plan's label as a predicate (AC-FACTS-02): "is out of date", "matches develop". */
export function savedPlanWords(saved: FolderMissingView["plans"]["saved"], baseBranch: string): string {
  const other = saved.comparedWith === "branch" ? "the branch" : baseBranch;
  switch (saved.label) {
    case "out_of_date": return "is out of date";
    case "matches_branch": return "matches the branch";
    case "matches_base": return `matches ${baseBranch}`;
    case "ahead": return `is ahead of ${other}`;
    case "not_compared": return "is not compared";
  }
}

/**
 * What `kiln run` prints for Folder missing (AC-GONE-03), in place of the summary and ● lines:
 *
 *   Folder missing · nothing has run
 *   This run’s folder no longer exists:
 *     ~/devel/.worktrees/invoice-evidence-collection/harbor-ledger  missing
 *
 *   The plan on origin/develop (0a3d75d) has 13 phases, 9 done. Kiln’s saved plan is out of date.
 *   Set the run up again: http://localhost:4317/invoice-evidence-collection
 */
export function formatFolderMissing(view: FolderMissingView, address: string | undefined, colors: TerminalColors): string {
  const failing = view.repositories.filter(repository => repository.state !== "in_place");
  const allMissing = failing.every(repository => repository.state === "missing");
  const heading = view.repositories.length > 1
    ? allMissing ? (failing.length === 1 ? "One of this run’s folders no longer exists:" : "This run’s folders no longer exist:") : "Some of this run’s folders aren’t the run’s worktrees:"
    : allMissing ? "This run’s folder no longer exists:" : failing[0]?.state === "holds_something_else" ? "This run’s folder now holds something else:" : "Kiln couldn’t check this run’s folder:";
  const state = (repository: FolderMissingView["repositories"][number]) => repository.state === "missing" ? "missing" : repository.state === "holds_something_else" ? "holds something else" : "couldn’t check";
  const base = view.plans.base;
  const plan = "error" in base
    ? `Kiln couldn’t read the plan on ${base.branch}. Kiln’s saved plan is not compared.`
    : `The plan on ${base.source === "origin" ? `origin/${base.branch}` : base.branch} (${base.sha.slice(0, 7)}) has ${base.total} phases, ${base.closed} done. Kiln’s saved plan ${savedPlanWords(view.plans.saved, base.branch)}.`;
  return [
    `${colors.amber("Folder missing")} · nothing has run`,
    heading,
    ...failing.map(repository => `  ${repository.savedFolder}  ${colors.red(state(repository))}`),
    "",
    plan,
    `Set the run up again: ${address === undefined ? "the Kiln page (the browser couldn’t be opened)" : colors.amber(address)}`,
  ].join("\n");
}
