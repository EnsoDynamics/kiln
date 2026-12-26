// What the progress screens say, worked out from the snapshot: the bar's times (time totals
// AC-TOTAL-01), how a phase is named (AC-PR-05) and a row's Details (AC-WATCH-01).
// A disconnected view retains last-known activity facts; transport loss is not interruption evidence.

import type { PhaseView, RepositoryDetails, RepositoryRow, Snapshot } from "../../../src/engine/snapshot.js";
import type { Effort } from "../../../src/state/records.js";
import { EFFORT_LABELS, joinAnd, plural } from "./documents-found.js";
import { clockTime, shortDuration, timeSpan, timingAt } from "./time.js";
import { activityKeyKind } from "../../../src/state/activity-keys.js";
import { stageOfTotal, stagePosition, stageRows } from "./requirements.js";

export { PR_ID, namedActivity, phaseName } from "../../../src/engine/run-words.js";
import { phasesWord } from "../../../src/engine/parallel-view.js";
import { PR_ID, namedActivity, phaseName } from "../../../src/engine/run-words.js";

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
 * `checking`: neither advances because Kiln can't check the session under way, not because the work is over.
 */
export function headerTotals(feature: Snapshot["feature"], now: Date, checking = false): HeaderTotals | undefined {
  // Earlier executions count too, from the first start (time totals AC-TOTAL-02).
  const start = feature.timingSince ?? feature.startedAt;
  if (!feature.timing || !start) return undefined;
  const { running, waiting } = timingAt(feature.timing, now.getTime());
  // An open after-delivery activity keeps the totals counting on a finished run; once it closes, the totals stand still (Kiln After Delivery AC-MERGE-05).
  const since = `${feature.state === "complete" && feature.completedAt && !feature.timing.advancing && !checking ? "started" : "since"} ${clockTime(start, now, { afterWord: true })}`;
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

/**
 * What the person paused after: the work that has finished since they chose the pause, or the one
 * phase they chose it for (Kiln Follow Your Run UI AC-PAUSE-03). Nothing when the pause took hold
 * before anything finished. A preflight is never what they asked for.
 *
 *   pausedAfter(snapshot)  // { name: "phases 3 and 4", several: true, doneAt: "2026-10-17T14:46:00Z" }
 */
export function pausedAfter(snapshot: Snapshot): { name: string; doneAt: string; several?: true } | undefined {
  const { requestedAt, requestedFor } = snapshot.pause;
  if (requestedAt === undefined) return undefined;
  const since = (at: string | undefined): at is string => at !== undefined && Date.parse(at) >= Date.parse(requestedAt);
  const phases = (snapshot.activities ?? snapshot.phases).filter(phase => phase.id !== PR_ID && phase.kind !== "preflight" && phase.state === "done" && since(phase.doneAt) && (requestedFor === undefined || phase.id === requestedFor));
  const stages = requestedFor === undefined ? stageRows(snapshot).filter(row => row.state === "done" && since(row.finishedAt)) : [];
  const doneAt = [...phases.map(phase => phase.doneAt!), ...stages.map(row => row.finishedAt!)].sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1);
  if (doneAt === undefined) return undefined;
  const plain = phases.filter(phase => !namedActivity(phase.id));
  const names = [...stages.map(row => row.title), ...(plain.length ? [phasesWord(plain.map(phase => phase.id))] : []), ...phases.filter(phase => namedActivity(phase.id)).map(phase => phaseName(phase.id, snapshot))];
  return { name: joinAnd(names), doneAt, ...(phases.length + stages.length > 1 ? { several: true as const } : {}) };
}

/** The phase Paused starts next: the row in Next. */
export function nextPhase(snapshot: Snapshot): PhaseView | undefined {
  return (snapshot.activities ?? snapshot.phases).find((phase) => phase.state === "next");
}

/**
 * What Resume launches on a run paused in its requirements, where the plan's rows are stages.
 *
 *   pausedStage(snapshot)  // { title: "Early stakeholder review", key: "kiln:early" }
 */
export function pausedStage(snapshot: Snapshot): { title: string; key: string } | undefined {
  if (!snapshot.requirements || snapshot.feature.phasesTotal > 0) return undefined;
  const next = stageRows(snapshot).find(row => row.state !== "done");
  return next ? { title: next.title, key: next.key } : snapshot.requirements.afterFinalFeedback === "build" ? { title: "the build", key: "build" } : undefined;
}

/** "Phase 3", "delivery audit", "final delivery": the stopped activity mid-sentence, as the hand-back page names it. */
export function activityInSentence(id: string, snapshot: Snapshot): string {
  const kind = activityKeyKind(id);
  if (kind === "requirements") return stagePosition(snapshot, id)?.row.title ?? "this requirements stage";
  if (kind === "merge" || kind === "plan_push") return kind === "merge" ? "the merge" : "the push of the plan";
  return namedActivity(id) ? phaseName(id, snapshot) : id === PR_ID ? "final delivery" : `Phase ${id}`;
}

/** How a stopped session ended, beside when: `exit <n>`, the signal's name, or the spawn error's code. */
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
  const after = snapshot.afterDelivery;
  // The merge and the push of the plan run after the last phase, and closing Kiln interrupts them as it does any session.
  const last = after?.planPush?.state === "running" ? "the push of the plan" : after?.merge?.state === "running" ? "the merge" : undefined;
  if (last) return `Kiln is running in your terminal. Keep it open: Ctrl+C there interrupts ${last}, and kiln run picks up where it left off.`;
  if (state === "complete") {
    const stays = snapshot.developmentDelivery?.authorization.enabled || snapshot.mergedBranches?.length ? "the workspace and recorded delivery results stay" : multiRepository ? "the pull requests and workspace stay" : "the pull request and worktree stay";
    return `Every phase is done. Ctrl+C in the terminal closes Kiln; ${stays}.`;
  }
  const running = (snapshot.inProgress ?? []).filter(one => one.current).map(one => one.phaseId);
  if (snapshot.inProgress && snapshot.preflightBeside?.current) return `Kiln is running in your terminal. Keep it open: Ctrl+C there interrupts ${["the preflight", ...(running.length ? [phasesWord(running)] : [])].join(" and ")}, and kiln run picks up where it left off.`;
  if (!snapshot.current && !running.length) return "Kiln is waiting in your terminal. Keep it open; Ctrl+C there closes Kiln, and kiln run picks up where it left off.";
  const what = !snapshot.current || running.length > 1 ? phasesWord(running) : snapshot.current.phaseId === PR_ID ? "the pull-request session" : activityKeyKind(snapshot.current.phaseId) === "requirements" ? "the current stage" : "the current phase";
  return `Kiln is running in your terminal. Keep it open: Ctrl+C there interrupts ${what}, and kiln run picks up where it left off.`;
}

/** When the next work starts, as its card says it. */
export const NEXT_WORDS = {
  resume_kiln: "Kiln starts this once you press Resume Kiln.",
  exiting: "Kiln is exiting after the current step, so this starts once it is open again.",
  pausing: "Kiln pauses before this starts, so it starts once you resume.",
  starting: "Kiln starts this next.",
} as const;
