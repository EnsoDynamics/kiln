// What the progress screens say, worked out from the snapshot: the bar's times (time totals
// AC-TOTAL-01), how a phase is named (AC-PR-05), a row's Details (AC-WATCH-01), and the Needs
// you screen's copy for every kind of stop (AC-STOP-02, AC-STOP-03; assumptions UI-007).
// A disconnected view retains last-known activity facts; transport loss is not interruption evidence.

import type { PhaseView, RepositoryDetails, RepositoryRow, Snapshot } from "../../../src/engine/snapshot.js";
import type { Effort } from "../../../src/state/records.js";
import { EFFORT_LABELS, joinAnd, plural } from "./documents-found.js";
import { clockTime, shortDuration, timeSpan, timingAt } from "./time.js";
import { activityKeyKind } from "../../../src/state/activity-keys.js";
import { auditName, type AuditName } from "../../../src/audit/audit-names.js";
import { stageOfTotal, stagePosition, stageRows } from "./requirements.js";

export { PR_ID, namedActivity, phaseName } from "../../../src/engine/run-words.js";
import { phasesWord } from "../../../src/engine/parallel-view.js";
import { PR_ID, namedActivity, phaseName } from "../../../src/engine/run-words.js";

/** An audit row's name, its title, line and sentence, from the facts the row carries (Kiln After Delivery AC-AUDIT-01). */
export function rowAuditName(row: Pick<PhaseView, "kind" | "loops" | "fixing">): AuditName {
  const loop = row.loops?.at(-1);
  return auditName({ kind: row.kind === "delivery_audit" ? "delivery_audit" : "test_audit", ...(loop ? { loop: { number: loop.number, limit: loop.limit } } : {}), ...(row.fixing ? { fixing: row.fixing } : {}) });
}
type NeedsYou = NonNullable<Snapshot["needsYou"]>;

/** A Preflight row's pill once finished: Ready, or No report as a warning (AC-PREFLIGHT-02, AC-PREFLIGHT-06). */
export function preflightPill(row: PhaseView): { text: string; warning: boolean } | undefined {
  if (row.kind !== "preflight" || row.state !== "done") return undefined;
  // A waived Codex-safety check followed by no report still reads No report, with the waived count beside it.
  if (row.preflight?.outcome === "no_report") return { text: "No report", warning: true };
  if (row.waivedChecks) return undefined;
  if (row.preflight?.outcome === "ready") return { text: "Ready", warning: false };
  return undefined;
}

/** "Phase 2b", or "The pull request". */
export function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "phase 2b of 5", "requirements stage 2 of 9", or "the pull request", which isn't counted (AC-PR-05). */
export function phaseOfTotal(snapshot: Snapshot, id: string): string {
  if (activityKeyKind(id) === "requirements") return stageOfTotal(stagePosition(snapshot, id)).toLowerCase();
  return namedActivity(id) ? phaseName(id, snapshot) : id === PR_ID ? "the pull request" : `phase ${id} of ${snapshot.feature.phasesTotal}`;
}

/** "Opus 5.5 · high effort", or the model alone when it takes no effort (UI-011 item 2). */
export function modelAndEffort(model: string, effort: Effort | undefined): string {
  return effort === undefined ? model : `${model} · ${(EFFORT_LABELS[effort] ?? effort).toLowerCase()} effort`;
}

/** The bar's times: the whole PRD's running and waiting time, and since when (time totals AC-TOTAL-01; Kiln Follow Your Run UI AC-JOURNEY-01). */
export interface HeaderTotals {
  running: string;
  waiting: string;
  since: string;
}

/**
 * Every session's running time and the rest of the time since the PRD started (AC-TOTAL-02),
 * with the counter the snapshot's timing marks as advancing carried on to `now` (AC-TOTAL-03).
 * Complete's timing advances neither, and says "started" in place of "since".
 */
export function headerTotals(feature: Snapshot["feature"], now: Date): HeaderTotals | undefined {
  // Earlier executions count too, from the first start (time totals AC-TOTAL-02).
  const start = feature.timingSince ?? feature.startedAt;
  if (!feature.timing || !start) return undefined;
  const { running, waiting } = timingAt(feature.timing, now.getTime());
  // An open after-delivery activity keeps the totals counting on a finished run; once it closes, the totals stand still (Kiln After Delivery AC-MERGE-05).
  const since = `${feature.state === "complete" && feature.completedAt && !feature.timing.advancing ? "started" : "since"} ${clockTime(start, now, { afterWord: true })}`;
  return { running: shortDuration(running), waiting: shortDuration(waiting), since };
}

/**
 * The After choice's {next activity} (Kiln Pause Now, "The Pause Now State"): "phase {id}" when
 * the running activity is a phase and another leaf follows it, otherwise "the next activity".
 *
 *   nextActivity(running, "2b")  // "phase 3"
 */
export function nextActivity(snapshot: Snapshot, id: string): string {
  if (namedActivity(id) || id === PR_ID) return "the next activity";
  const rows = snapshot.activities ?? snapshot.phases;
  const at = rows.findIndex(row => row.id === id);
  const next = at === -1 ? undefined : rows.slice(at + 1).find(row => row.state === "planned" && !row.splitInto?.length);
  return next && !namedActivity(next.id) && next.id !== PR_ID && next.kind !== "preflight" ? `phase ${next.id}` : "the next activity";
}

/** The last thing the agent said, as the paused card quotes it: whole when short, else cut at a word with an ellipsis. */
export function shortQuote(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, "")}…`;
}

/** The phase's commits in one repository, as a current-phase panel lists them. */
export interface RepositoryCommitsView {
  name: string;
  /** What it is shown by (find repositories anywhere AC-FOLDER-02). */
  label?: string;
  addedInPhase?: string;
  commits: { sha: string; subject: string }[];
}

/** A Details row: a term and its value, and under a multi-repository PRD's Commits, the repositories it counts. */
export interface DetailRow {
  term: string;
  value: string;
  mono?: true;
  /** Each repository's worktree, branch, commit count and latest commit (Complete's Details). */
  repositories?: RepositoryDetails[];
  /** Each repository's commits, `sha subject` (the current-phase panel). */
  commits?: RepositoryCommitsView[];
}

/**
 * A phase's Details rows (AC-WATCH-01): when it ran, the model and effort, its worktree, branch,
 * commits and session. A multi-repository PRD's Details give each repository's worktree, branch
 * and commits under Commits in place of the one worktree and branch (multi-repo AC-PRS-03).
 */
export function detailRows(details: NonNullable<PhaseView["details"]>, now: Date): DetailRow[] {
  const rows: DetailRow[] = [];
  if (details.to !== undefined) rows.push({ term: "Ran", value: timeSpan(details.from, details.to, now) });
  if (details.agent) rows.push({ term: "Agent", value: details.agent });
  if (details.providerSessionId) rows.push({ term: `${details.agentId === "cursor" ? "Cursor" : details.agentId === "antigravity" ? "Antigravity CLI" : "Codex"} conversation`, value: details.providerSessionId, mono: true });
  rows.push({ term: "Model", value: modelAndEffort(details.model, details.effort) });
  if (details.repositories !== undefined) {
    const total = details.repositories.reduce((sum, repository) => sum + repository.commitCount, 0);
    rows.push({ term: "Commits", value: commitsAcross(total, details.repositories.length), ...(total > 0 ? { repositories: details.repositories } : {}) });
    rows.push({ term: "Session", value: details.sessionId, mono: true });
    return rows;
  }
  rows.push({ term: "Worktree", value: details.worktree, mono: true });
  rows.push({ term: "Branch", value: details.branch, mono: true });
  if (details.commitCount !== undefined) rows.push({ term: "Commits", value: commitsLine(details.commitCount, details.latestCommit) });
  rows.push({ term: "Session", value: details.sessionId, mono: true });
  return rows;
}

/** "3 in 2 repositories", or "None yet for this phase" (multi-repo AC-PRS-03). */
export function commitsAcross(count: number, repositoryCount: number): string {
  if (count === 0) return "None yet for this phase";
  return `${count} in ${plural(repositoryCount, "repository", "repositories")}`;
}

/** "1 commit · latest 3e8b2f1": one repository's line under a multi-repository PRD's Commits. */
export function repositoryCommitsLine(count: number, latest: string): string {
  return `${plural(count, "commit", "commits")} · latest ${latest.slice(0, 7)}`;
}

/** The phase's commits by repository, each with its added-in-phase label from the PRD's repositories. */
export function commitsByRepository(snapshot: Snapshot, repositories: { name: string; label?: string; commits: { sha: string; subject: string }[] }[]): RepositoryCommitsView[] {
  return repositories.map((repository) => {
    const addedInPhase = snapshot.repositories.find((row) => row.name === repository.name)?.addedInPhase;
    return { name: repository.name, ...(repository.label === undefined ? {} : { label: repository.label }), ...(addedInPhase === undefined ? {} : { addedInPhase }), commits: repository.commits };
  });
}

/** What a repository is shown by: its label, once another of the PRD's repositories shares its short name (find repositories anywhere AC-FOLDER-02). */
export function repositoryLabel(snapshot: Snapshot, name: string): string {
  return snapshot.repositories.find((row) => row.name === name)?.label ?? name;
}

/** "added in phase 2b" (multi-repo AC-ADD-03). */
export function addedLabel(phaseId: string): string {
  return `added in phase ${phaseId}`;
}

const COUNT_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** A count in a sentence the page writes: a word up to ten, digits above. */
export const countWord = (count: number): string => COUNT_WORDS[count] ?? String(count);

/**
 * The repositories' count under the workspace folder, with the ones sessions added (multi-repo
 * AC-SPACE-05, AC-ADD-03).
 *
 *   repositoriesLine(rows)  // "4 repositories, one added in phase 2b"
 */
export function repositoriesLine(rows: RepositoryRow[]): string {
  const count = plural(rows.length, "repository", "repositories");
  const added = rows.filter((row) => row.addedInPhase !== undefined);
  if (added.length === 0) return count;
  const phases = [...new Set(added.map((row) => row.addedInPhase!))];
  const many = COUNT_WORDS[added.length] ?? String(added.length);
  return `${count}, ${many} added in ${phases.length === 1 ? "phase" : "phases"} ${joinAnd(phases)}`;
}

/**
 * A folder as the screens show it, ending in "/", split before its last name, where the
 * multi-repo mockups let it break.
 *
 *   folderShown("~/devel/acme/.worktrees/customer-returns")  // ["~/devel/acme/.worktrees/", "customer-returns/"]
 */
export function folderShown(path: string): [string, string] {
  const folder = path.endsWith("/") ? path : `${path}/`;
  const end = folder.slice(0, -1).lastIndexOf("/") + 1;
  return [folder.slice(0, end), folder.slice(end)];
}

/** "3 · latest a1c4e09", or "None yet for this phase". */
export function commitsLine(count: number, latest: string | undefined): string {
  if (count === 0) return "None yet for this phase";
  return latest ? `${count} · latest ${latest.slice(0, 7)}` : `${count}`;
}

/** The phase Paused holds after: the Done phase that finished last, when it ran in Kiln. */
export function pausedAfter(snapshot: Snapshot): PhaseView | undefined {
  return (snapshot.activities ?? snapshot.phases)
    .filter((phase) => phase.id !== PR_ID && phase.state === "done" && phase.doneAt !== undefined)
    .sort((a, b) => Date.parse(a.doneAt!) - Date.parse(b.doneAt!))
    .at(-1);
}

/** The phase Paused starts next: the row in Next. */
export function nextPhase(snapshot: Snapshot): PhaseView | undefined {
  return (snapshot.activities ?? snapshot.phases).find((phase) => phase.state === "next");
}

/**
 * What Paused says on a run still in its requirements, where the plan's rows are stages: the stage
 * that finished before the pause and the one Start launches, by title.
 *
 *   pausedStages(snapshot)  // { after: { title: "Autonomous PRD refinement", doneAt }, next: { title: "Early stakeholder review", key: "kiln:early" } }
 */
export function pausedStages(snapshot: Snapshot): { after?: { title: string; doneAt?: string }; next?: { title: string; key: string } } | undefined {
  if (!snapshot.requirements || snapshot.feature.phasesTotal > 0) return undefined;
  const rows = stageRows(snapshot);
  const after = rows.filter(row => row.state === "done").at(-1);
  const next = rows.find(row => row.state !== "done");
  if (!next && snapshot.requirements.afterFinalFeedback === "build") {
    return { ...(after ? { after: { title: after.title, ...(after.finishedAt ? { doneAt: after.finishedAt } : {}) } } : {}), next: { title: "the build", key: "build" } };
  }
  return { ...(after ? { after: { title: after.title, ...(after.finishedAt ? { doneAt: after.finishedAt } : {}) } } : {}), ...(next ? { next: { title: next.title, key: next.key } } : {}) };
}

export interface NeedsYouCopy {
  headline: string;
  /** The line under the headline. */
  line: string;
  /** The facts row: the exit, the time it stopped, the last skill seen. Absent when no session ran or it can't be resumed. */
  showFacts: boolean;
  /** Step 1: the resume command, a fresh session in its place, or nothing at a broken plan. */
  firstStep: "resume" | "fresh" | "none";
  /** The "Session can't be opened?" link, left out where step 1 already offers the fresh session. */
  freshLink: boolean;
  finishTitle: string;
  finishText: string;
  checkAgainText: string;
  sideHeading: string;
  /** The line under Check again; empty when the stop shows none. */
  footnote: string;
  /** What Resume does, and the note's placeholder, when Resume is offered (usage-limit recovery AC-RESUME-01 to 03). */
  resumeText: string;
  notePlaceholder: string;
}

/** `agent` is the activity's own agent (AC-AGENTS-04), for a stop whose session identity names none; `stageTitle` names a stopped requirements stage as its row does. */
export function needsYouCopy(stop: NeedsYou, settings: Snapshot["settings"], now: Date, multiRepository = false, developmentDelivery = false, agent = "Claude Code", stageTitle?: string): NeedsYouCopy {
  const copy = stopCopy(stop, settings, now, multiRepository, developmentDelivery, agent, stageTitle);
  if (stop.rowsAreCompletionChecks) return activityKeyKind(stop.phaseId) === "merge" || activityKeyKind(stop.phaseId) === "plan_push" ? copy : { ...copy, sideHeading: "Completion checks" };
  // Rows saved at the stop read Why Kiln stopped, and wording that calls them the completion checks waits until they are (AC-STOPCHECK-01).
  const rowsAsChecks = new Set(["This is the same check Kiln runs after every phase. Later phases wait until it passes.", "This is the check Kiln runs after the pull-request session.", "These are the current delivery finalization checks."]);
  return {
    ...copy,
    sideHeading: "Why Kiln stopped",
    footnote: rowsAsChecks.has(copy.footnote) ? "" : copy.footnote,
    finishText: copy.finishText.replace(/ Kiln only looks at the (three|four) checks this page lists, so it doesn’t matter how/, " It doesn’t matter how"),
  };
}

/** "Phase 3", "delivery audit", "final delivery": the stopped activity mid-sentence, as the hand-back page names it. */
export function activityInSentence(id: string, snapshot: Snapshot): string {
  if (activityKeyKind(id) === "requirements") return stagePosition(snapshot, id)?.row.title ?? "this requirements stage";
  return namedActivity(id) ? phaseName(id, snapshot) : id === PR_ID ? "final delivery" : `Phase ${id}`;
}

function stopCopy(stop: NeedsYou, settings: Snapshot["settings"], now: Date, multiRepository: boolean, developmentDelivery: boolean, activityAgent: string, stageTitle?: string): NeedsYouCopy {
  const by = (stop.agent ?? activityAgent) === "Claude Code" ? "Claude" : stop.agent ?? activityAgent;
  const isPr = stop.phaseId === PR_ID;
  const isStage = activityKeyKind(stop.phaseId) === "requirements";
  const name = activityKeyKind(stop.phaseId) === "audit" ? "This audit" : activityKeyKind(stop.phaseId) === "preflight" ? "The preflight" : isStage ? stageTitle ?? "This requirements stage" : capitalized(phaseName(stop.phaseId));
  const copy: NeedsYouCopy = {
    headline: isPr ? developmentDelivery ? "The delivery finalization session ended before it was done." : "The pull-request session ended before it was done." : `${name} ended before it was done.`,
    line: "",
    showFacts: true,
    firstStep: "resume",
    freshLink: true,
    finishTitle: isPr && developmentDelivery ? "Finish the remaining delivery and review work" : isPr ? `Open the pull request with ${by}, the way you normally would` : `Finish the phase with ${by}, the way you normally would`,
    finishText: developmentDelivery ? "Use the saved target authority and current checks this page lists. Confirm required merge, deployment and artifact verification evidence; finalization accounts for every repository’s delivered and remaining review work." : isPr
      ? multiRepository
        ? `Each changed repository needs a ready pull request from ${settings.featureBranch} into its intended base, or proof that its current feature commit is already merged into that base.`
        : `Kiln accepts a ready pull request from ${settings.featureBranch} into ${settings.baseBranch}, or proof that its current feature commit is already merged into that base.`
      : `Finish it however you like. Kiln only looks at the ${stop.checks.length === 4 ? "four" : "three"} checks this page lists, so it doesn’t matter how the phase gets closed, committed and pushed.`,
    checkAgainText: developmentDelivery ? "Kiln rechecks current Git, GitHub and required artifact evidence before advancing or completing. Unresolved evidence keeps this execution stopped." : isPr
      ? "Kiln checks GitHub and the worktrees. When every changed repository has a ready pull request or verified prior integration, the feature is complete."
      : "Kiln re-checks Git. If the phase is done, it starts the next one, or pauses first if you pressed Pause after this phase.",
    sideHeading: isPr ? "Kiln finishes when" : "Kiln continues when",
    footnote: isPr ? developmentDelivery ? "These are the current delivery finalization checks." : "This is the check Kiln runs after the pull-request session." : "This is the same check Kiln runs after every phase. Later phases wait until it passes.",
    // The pull-request session carries on opening the pull request in place of the phase (usage-limit recovery technical design, "Screens").
    resumeText: isPr
      ? developmentDelivery
        ? "Kiln checks current delivery evidence first. If work remains, it picks up the same session with its full history and sends your reply before resolving the outstanding evidence, branch synchronization, review work or description links. Confirmed deliveries stay recorded; a review PR is needed only where work remains. Finalization does not authorize merging remaining review work."
        : `Kiln checks delivery first, including whether the work is already merged. If delivery is incomplete, it picks up the same session, with its full history, and sends your reply before continuing to open ${multiRepository ? "the remaining pull requests" : "the pull request"}.`
      : `Kiln checks Git first. If the phase isn’t done, it picks up the same session, with its full history, and sends your reply before continuing with ${name}. Then the plan continues as usual.`,
    notePlaceholder: "Give instructions, answer its question, or ask what you need to know before it continues.",
  };

  // A requirements stage is finished, checked and carried on as a stage, never as a phase (Kiln Requirements Stages AC-STAGE-04, mockup 13).
  if (isStage) Object.assign(copy, {
    finishTitle: `Finish this stage with ${by}, the way you normally would`,
    finishText: "Finish it however you like. Kiln only looks at the checks this page lists.",
    checkAgainText: "Kiln re-checks Git. Once everything is committed, it pushes the branch and goes on. The next stage’s session finds where the PRD stands from the documents, so commit this stage’s work only when it is finished.",
    footnote: "Later stages wait until this passes.",
    resumeText: "Kiln first checks the work, as Check again does. If anything is not committed, it picks up the same session, with its full history, and sends your reply before it carries on with this stage. If everything is committed, it goes on, and a fresh session applies your reply as feedback before the next stage starts.",
  });
  // The session finished and only a step Kiln takes itself failed: the page is headed by that step, with what Git said (Kiln Home Status and Navigation AC-WHY-01).
  if (stop.ownStep) return { ...copy, headline: "Kiln couldn’t push the feature branch.", line: `Git said: ${stop.ownStep.detail}` };
  // A stopped merge session (Kiln After Delivery AC-MERGE-06, mockup state 4): GitHub decides, and nothing starts a fresh merge session.
  if (activityKeyKind(stop.phaseId) === "merge" && stop.kind !== "selection" && stop.kind !== "billing") {
    const closed = stop.checks.filter(check => !check.passed && check.facts.some(fact => fact.includes("was closed on GitHub without merging")));
    return {
      ...copy,
      headline: "The merge session stopped before merging.",
      line: closed.length ? closed.flatMap(check => check.facts).join(" ") : `${multiRepository ? "The pull requests not yet merged are" : "The pull request is"} unchanged on GitHub.`,
      freshLink: false,
      finishTitle: `Merge with ${by}, the way you normally would`,
      finishText: "GitHub decides: once every pull request shows merged into its base branch, the merge is done.",
      checkAgainText: "Kiln reads each pull request on GitHub. Once every one shows merged, Kiln shows Merged and checks for new phases.",
      sideHeading: "Kiln shows Merged when",
      footnote: "GitHub shows each pull request merged into its base branch.",
      resumeText: "Kiln reads GitHub first. If a pull request is still to merge, it picks up the same session, with its full history, and sends your reply before it carries on: the merge where it stopped, the tests, the push, the required checks and the merge.",
    };
  }
  // A stopped push session (Kiln After Delivery AC-BACK-05, AC-MERGE-06): origin decides, and nothing starts a fresh push session.
  if (activityKeyKind(stop.phaseId) === "plan_push" && stop.kind !== "selection" && stop.kind !== "billing") {
    const base = `origin/${settings.baseBranch}`;
    return {
      ...copy,
      headline: "The push session stopped before pushing the plan.",
      line: `Nothing Kiln can see was pushed to ${base}.`,
      freshLink: false,
      finishTitle: "Push the plan yourself, the way you normally would",
      finishText: `${base} decides: once it holds this PRD’s documents, the push is done.`,
      checkAgainText: `Kiln reads ${base}. Once it holds the plan, Kiln checks for new phases again and starts the build when the same phases are still ready.`,
      sideHeading: "Kiln goes on when",
      footnote: `${base} holds this PRD’s documents.`,
      resumeText: `Kiln reads ${base} first. If the plan is still to push, it picks up the same session, with its full history, and sends your reply before it carries on. A reply can tell it to push the other commits too, or how to combine the documents.`,
    };
  }
  if (activityKeyKind(stop.phaseId) === "audit") {
    Object.assign(copy, { headline: "The audit ended before its work was resolved.", finishTitle: "Finish the assigned audit", finishText: "Kiln checks the audit's report, the plan and Git again. Resume continues the audit in its original conversation so it can finish or correct its report.", checkAgainText: "Kiln validates the report, current work and retained delivery obligations before continuing automatically.", footnote: stop.resumeOffered ? "Check again checks completion. To continue unfinished audit work, press Resume; your reply is optional." : "A successful process exit does not establish an audit result.", resumeText: "Kiln checks the audit first. If it is unfinished, Resume sends your reply and the saved audit task to the same conversation." });
  }
  // Only Kiln's record stops a finished phase: say so, and Needs you leads with Mark complete (AC-WAIVE-02 in Kiln Completion Waivers).
  if (stop.bookkeeping) {
    const builder = stop.bookkeeping.finishedBy === stop.phaseId ? "Its own session" : `${capitalized(phaseName(stop.bookkeeping.finishedBy))}’s session`;
    return { ...copy, headline: `${name} is done. Only Kiln’s record of it is out of date.`, line: `${builder} built and closed it, and Kiln accepted it then. The documents its delivery assessment was made against have changed since, and no session is left to assess it again. Kiln found nothing else missing: mark it complete to carry on.`, showFacts: false, firstStep: "none", freshLink: false };
  }
  // Nothing to approve: the account couldn't be checked (AC-ROUTE-05).
  if (stop.accountCheckFailed) {
    return {
      ...copy,
      headline: "Kiln couldn’t check your Claude Code account.",
      line: "This usually means the computer was busy, not that anything is wrong with your subscription. Your work is saved. Kiln keeps checking and carries on by itself once it gets an answer.",
      showFacts: false, firstStep: "none", freshLink: false, sideHeading: "Why Kiln stopped",
      footnote: "When the check passes, Kiln carries on with the run.",
    };
  }
  if (stop.kind === "billing") return { ...copy, headline: "The next AI launch is held for review.", line: "Your recorded session and completed work are saved. Review billing below, then explicitly continue.", showFacts: true, firstStep: "none", freshLink: false, finishTitle: "Review billing above", finishText: "Approve the detected billing route, or change its source and recheck. Use Resume for a saved conversation; use Check again if no AI run has started.", sideHeading: "Billing and continuation", checkAgainText: "Local completion checks remain available. Any AI work still requires current billing eligibility.", footnote: "Approval and rechecking do not resume AI work." };
  if (stop.kind === "selection") {
    return {
      ...copy,
      headline: `${isPr ? developmentDelivery ? "The delivery finalization session" : "The pull-request session" : name} hasn’t started.`,
      line: "Check the selected agent’s model, effort and sign-in below, then press Check again. No new session has started.",
      showFacts: false,
      firstStep: "none",
      freshLink: false,
      sideHeading: "Agent selection and readiness",
      footnote: "Check again refreshes the selected agent before starting a new session.",
    };
  }
  if (stop.kind === "plan" && activityKeyKind(stop.phaseId) === "run") {
    const branch = stop.checks.some(check => !check.passed && check.name === "Feature branch current");
    return {
      ...copy,
      headline: branch ? "Kiln can’t bring the feature branch up to date." : "Kiln can’t read the phase plan.",
      line: "No new phase starts until this is fixed. What Kiln found is under Why Kiln stopped.",
      showFacts: false,
      firstStep: "none",
      freshLink: false,
      finishTitle: branch ? "Fix the feature branch" : "Fix the phase plan",
      finishText: branch
        ? "Fix the feature branch named under Why Kiln stopped, then Check again."
        : "Kiln reads the plan from the feature branch, so commit the fix there. It checks that every phase file has its own phase number, every `## Split into` row has a file, and every phase file is listed.",
      sideHeading: "Kiln continues when",
      footnote: "",
      checkAgainText: "Kiln brings the feature branch up to date and reads the plan again. If both work, it carries on with the next phase, or pauses first if you pressed Pause.",
    };
  }
  if (stop.kind === "plan") {
    return {
      ...copy,
      headline: `${name} hasn’t started.`,
      line: "Kiln read the phase plan and found the problem under Why Kiln stopped.",
      showFacts: false,
      firstStep: "none",
      finishTitle: "Fix the phase plan",
      finishText: "Kiln only checks that the plan reads: every phase file has its own phase number, every `## Split into` row has a file, and every phase file is listed.",
      // Nothing ran, so the screen shows only the plan problem, the fresh-session link and Check again (UI-007 item 3).
      sideHeading: "Kiln continues when",
      footnote: "",
      checkAgainText: `Kiln reads the plan again. If it reads, Kiln starts ${phaseName(stop.phaseId)}, or pauses first if you pressed Pause.`,
    };
  }
  // A session that ran with no resume command has no transcript for `claude --resume`: step 1 is the fresh session (OUT-003).
  if (stop.sessionId !== undefined && stop.resumeCommand === undefined && !stop.spawnError && stop.kind !== "not_resumable") {
    copy.firstStep = "fresh";
    copy.freshLink = false;
  }
  if (stop.interrupted) {
    const when = clockTime(stop.stoppedAt, now, { afterWord: true });
    return {
      ...copy,
      line: `Kiln was interrupted ${stop.stoppedAtIsLastOutput ? "" : `at ${when} `}while this session was working, and needs recovery before it can continue.${stop.stoppedAtIsLastOutput ? ` Its last output was at ${when}.` : ""} These are the last lines it wrote.`,
      showFacts: false,
    };
  }
  if (stop.kind === "not_resumable") {
    const when = clockTime(stop.stoppedAt, now, { afterWord: true });
    // After the person's Resume nothing need have been interrupted (usage-limit recovery AC-RESUME-04).
    const line = stop.pressedResume
      ? `Kiln couldn’t resume this session when you pressed Resume. ${stop.stoppedAtIsLastOutput ? "Its last output was" : "It had stopped"} at ${when}. These are the last lines it wrote.`
      : `Kiln was interrupted ${stop.stoppedAtIsLastOutput ? "" : `at ${when} `}while this session was working, and couldn’t resume it.${stop.stoppedAtIsLastOutput ? ` Its last output was at ${when}.` : ""} These are the last lines it wrote.`;
    return {
      ...copy,
      line,
      showFacts: false,
      firstStep: "fresh",
      freshLink: false,
    };
  }
  if (stop.spawnError) {
    if (stop.resumeCommand === undefined) {
      return { ...copy, line: "Kiln couldn’t start this session. This is the error it got.", firstStep: "fresh", freshLink: false };
    }
    return { ...copy, line: "Kiln couldn’t restart this session. These are the last lines it wrote, ending with the error it got." };
  }
  // A check stopped an implementation phase no Kiln session worked on: there is no session ending to describe.
  if (!isPr && !namedActivity(stop.phaseId) && stop.sessionId === undefined && stop.finalMessage === undefined && stop.exitCode === undefined && stop.signal === undefined) return { ...copy, headline: `${name} hasn’t passed its checks.`, line: "No Kiln session ran this phase. Kiln checked it and found what’s under Why Kiln stopped.", showFacts: false, firstStep: "fresh", freshLink: false };
  if (stop.finalMessage !== undefined) return { ...copy, line: "Kiln doesn’t try to interpret why. This is how the session ended." };
  if (stop.stoppedByHook) return { ...copy, line: "A hook stopped the session before it gave a final message. These are the last lines it wrote, ending with the hook’s reason." };
  if (stop.signal !== undefined) return { ...copy, line: `The session was ended by ${stop.signal} with no final message. These are the last lines it wrote.` };
  if (stop.exitCode !== undefined && stop.exitCode !== 0) return { ...copy, line: "The session exited with an error and no final message. These are the last lines it wrote." };
  return { ...copy, line: "The session exited with no final message. These are the last lines it wrote." };
}

/** The facts row's first part: `exit <n>`, the signal's name, or the spawn error's code. */
export function endingFact(stop: NeedsYou): string | undefined {
  if (stop.spawnError) return stop.spawnError.code;
  if (stop.signal !== undefined) return stop.signal;
  if (stop.exitCode !== undefined) return `exit ${stop.exitCode}`;
  return undefined;
}

/**
 * The line about Kiln's terminal under the run page's Accounts card (PRD AC-VIEW-07, AC-KEEP-01):
 * what it is for, and what closing it does at this point of the run.
 */
export function terminalLine(snapshot: Snapshot): string {
  const { state, multiRepository } = snapshot.feature;
  if (state === "complete") {
    const stays = snapshot.developmentDelivery?.authorization.enabled || snapshot.mergedBranches?.length ? "the workspace and recorded delivery results stay" : multiRepository ? "the pull requests and workspace stay" : "the pull request and worktree stay";
    return `Every phase is done. Ctrl+C in the terminal closes Kiln; ${stays}.`;
  }
  const running = (snapshot.inProgress ?? []).filter(one => one.current).map(one => one.phaseId);
  if (!snapshot.current && !running.length) return "Kiln is waiting in your terminal. Keep it open; Ctrl+C there closes Kiln, and kiln run picks up where it left off.";
  const what = !snapshot.current || running.length > 1 ? phasesWord(running) : snapshot.current.phaseId === PR_ID ? "the pull-request session" : activityKeyKind(snapshot.current.phaseId) === "requirements" ? "the current stage" : "the current phase";
  return `Kiln is running in your terminal. Keep it open: Ctrl+C there interrupts ${what}, and kiln run picks up where it left off.`;
}
