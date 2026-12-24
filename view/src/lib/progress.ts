// What the progress screens say, worked out from the snapshot: the header's state (PRD
// AC-WATCH-02), how a phase is named (AC-PR-05), each plan row's facts (AC-WATCH-01), and the
// Needs you screen's copy for every kind of stop (AC-STOP-02, AC-STOP-03; assumptions UI-007).
// A disconnected view retains last-known activity facts; transport loss is not interruption evidence.

import type { PhaseView, RepositoryDetails, RepositoryRow, Snapshot } from "../../../src/engine/snapshot.js";
import type { Effort } from "../../../src/state/records.js";
import { EFFORT_LABELS, joinAnd, plural } from "./documents-found.js";
import { ago, clockTime, limitTime, shortDuration, timeSpan, timingAt, timingText } from "./time.js";
import { activityKeyKind } from "../../../src/state/activity-keys.js";
import { auditName, positionText, type AuditName } from "../../../src/audit/audit-names.js";
import type { PauseNowView } from "../../../src/live/pause-now.js";
import { stageOfTotal, stagePosition, stageRows, stagesDone } from "./requirements.js";

export { PR_ID, namedActivity, phaseName } from "../../../src/engine/run-words.js";
import { PR_ID, finishedRunWaits, headerLine, journalHoldsRun, namedActivity, phaseName, runWords } from "../../../src/engine/run-words.js";
import { CHECKING_SESSION } from "../../../src/engine/parallel-view.js";

/** An audit row's name, its title, line and sentence, from the facts the row carries (Kiln After Delivery AC-AUDIT-01). */
export function rowAuditName(row: Pick<PhaseView, "kind" | "loops" | "fixing">): AuditName {
  const loop = row.loops?.at(-1);
  return auditName({ kind: row.kind === "delivery_audit" ? "delivery_audit" : "test_audit", ...(loop ? { loop: { number: loop.number, limit: loop.limit } } : {}), ...(row.fixing ? { fixing: row.fixing } : {}) });
}
type NeedsYou = NonNullable<Snapshot["needsYou"]>;

/**
 * The plan's rows with the planned Preflight row in place (build preflight "Display Contract"):
 * above `snapshot.preflight.planned.before`, or last when that is `end` or has no row.
 */
export function withPlannedPreflight(rows: PhaseView[], snapshot: Snapshot): PhaseView[] {
  const planned = snapshot.preflight?.planned;
  if (!planned) return rows;
  // It shows the Preflight choice, as an activity with no start (Kiln Phase Model Tiers, "The planned Preflight row"; Kiln Preflight and Pull Request Models AC-SPLIT-01).
  const row: PhaseView = { id: "preflight-planned", kind: "preflight", title: "Preflight", file: "", state: "planned", finishedByPerson: false, ...(planned.model ? { model: planned.model } : {}) };
  const named = planned.before === "end" ? -1 : rows.findIndex(one => one.id === planned.before);
  // One that would sit last sits above the first batch of test fixes not yet started (Kiln Planned Test Fix Batches, "Where the rows sit").
  const at = planned.before === "end" ? rows.findIndex(one => one.plannedActivity && one.fixing?.batch) : named;
  return at === -1 ? [...rows, row] : [...rows.slice(0, at), row, ...rows.slice(at)];
}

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

export type HeaderKind = "implementing" | "pausing" | "interrupted" | "paused" | "needs_you" | "waiting" | "complete" | "review" | "held" | "unconfirmed";

/** The header's PRD total line: the whole PRD's running and waiting time, and since when (time totals AC-TOTAL-01). */
export interface HeaderTotals {
  running: string;
  waiting: string;
  since: string;
}

export interface HeaderState {
  kind: HeaderKind;
  label: string;
  facts: string[];
  totals?: HeaderTotals;
  /** False when the header keeps a Pausing label after the session's process has ended, so the pill doesn't spin (Kiln Run It Again AC-LIVE-01). */
  spinning?: boolean;
}

/**
 * The pill under the feature name, the facts beside it (AC-WATCH-02) and, once the PRD has
 * started, its total line (time totals AC-TOTAL-01). A wait reads Waiting for usage.
 * Disconnected views label it last known without asserting the work stopped (live-session
 * control AC-LIVE-02); the caller passes the last-seen time as `now` there, so the totals hold.
 * During the closing audits it names the loop from the snapshot's position: a running audit's or
 * session of test fixes' as the pill, and at a Needs you stop the latest loop beside the stopped
 * activity (Kiln Deliver When Audit Loops Run Out AC-STOP-05); a phase reads as any phase.
 *
 *   headerState(running, true, now).totals  // { running: "6h 12m", waiting: "1h 47m", since: "since Tue 9:02 AM" }
 */
export function headerState(snapshot: Snapshot, connected: boolean, now: Date): HeaderState {
  const state = headerStateOnly(snapshot, connected, now);
  // A missing folder replaces where the PRD stands (missing-worktree recovery AC-GONE-02).
  if (snapshot.feature.state === "folder_missing") return state;
  const totals = headerTotals(snapshot.feature, now, state.kind === "unconfirmed");
  return totals ? { ...state, totals } : state;
}

/**
 * Every session's running time and the rest of the time since the PRD started (AC-TOTAL-02),
 * with the counter the snapshot's timing marks as advancing carried on to `now` (AC-TOTAL-03).
 * Complete's timing advances neither, and gives the span instead of "since". `checking`: neither
 * advances because Kiln can't check the session under way, not because the work is over.
 */
export function headerTotals(feature: Snapshot["feature"], now: Date, checking = false): HeaderTotals | undefined {
  // Earlier executions count too, from the first start (time totals AC-TOTAL-02).
  const start = feature.timingSince ?? feature.startedAt;
  if (!feature.timing || !start) return undefined;
  const { running, waiting } = timingAt(feature.timing, now.getTime());
  // An open after-delivery activity keeps the totals counting on a finished run; once it closes, the span ends there (Kiln After Delivery AC-MERGE-05).
  const since = feature.state === "complete" && feature.completedAt && !feature.timing.advancing && !checking ? timeSpan(start, feature.completeUntil ?? feature.completedAt, now) : `since ${clockTime(start, now, { afterWord: true })}`;
  return { running: shortDuration(running), waiting: shortDuration(waiting), since };
}

/** Beside the count while the run couldn't be read again after Kiln stopped waiting for an instruction. */
const CHECK_FAILED = "Could not check the run";

const PARALLEL_KINDS = { needs_you: "needs_you", interrupted: "interrupted", running: "implementing", pausing: "pausing", paused: "paused", waiting: "waiting", unconfirmed: "unconfirmed" } as const;

/**
 * While phases run side by side (Kiln Parallel Phases AC-PAGE-03): the state row the run's
 * header ranks, with the phases it names, when the first stopped, and the line's additions; with
 * one phase under In parallel, today's row with the additions after it.
 */
function headerStateOnly(snapshot: Snapshot, connected: boolean, now: Date): HeaderState {
  const state = headerStateToday(snapshot, connected, now);
  const line = connected && !["complete", "folder_missing"].includes(snapshot.feature.state) && !snapshot.home?.held ? headerLine(snapshot) : undefined;
  if (!line) return state;
  // Held back by an instruction, the run reads Needs you, with what is under way in the additions (Kiln Run It Again, "What is held").
  const ranked = journalHoldsRun(snapshot) ? undefined : snapshot.header?.state;
  if (!ranked) return { ...state, facts: [...state.facts, ...line.additions] };
  const done = `${snapshot.feature.phasesDone} of ${snapshot.feature.phasesTotal} phases done`;
  // What the state row names, and when it stopped, stand in place of the count (mockup's header).
  const named = [...(line.subject ? [line.subject] : []), ...(line.stoppedAt ? [`Stopped ${clockTime(line.stoppedAt, now, { afterWord: true })}`] : [])];
  const pausingRunning = ranked.kind !== "pausing" || (snapshot.inProgress ?? []).some(phase => phase.headerState === "pausing" && phase.current !== undefined && !phase.current.unconfirmed);
  return { kind: PARALLEL_KINDS[ranked.kind], label: line.label, facts: [...(named.length ? named : [done]), ...line.additions], ...(pausingRunning ? {} : { spinning: false }) };
}

function headerStateToday(snapshot: Snapshot, connected: boolean, now: Date): HeaderState {
  const { feature } = snapshot;
  // Before the phase plan is written a run counts its requirements stages, not phases (Kiln Requirements Stages AC-STAGE-03).
  const done = snapshot.requirements && feature.phasesTotal === 0 ? stagesDone(snapshot) : `${feature.phasesDone} of ${feature.phasesTotal} phases done`;
  const current = feature.currentPhaseId ?? snapshot.current?.phaseId;
  // The pill's words for a connected run are the run's own, which its status answer also gives the home screen (Kiln Home Status and Navigation AC-GROUP-03).
  const { kind, label: words } = runWords(snapshot);
  // An instruction Kiln can't tell the result of holds the run back, whatever it is at: no stop is named, since there may be none (Kiln Run It Again AC-HOLD-03).
  if (journalHoldsRun(snapshot) && connected && feature.state !== "folder_missing") return { kind: "needs_you", label: "Needs you", facts: [done] };
  // A run held by its home screen's Exit after the current step says so in place of the step it would start next (Kiln Home Status and Navigation, "Its header").
  if (snapshot.home?.held && connected) return { kind: "held", label: "Home screen exiting", facts: [done, "The home screen is exiting after the current step; Keep Kiln open there carries on"] };
  // Its one session can't be checked: nothing is said to work, whatever the session was doing (Kiln Run It Again AC-LIVE-01).
  if (kind === "unconfirmed" && connected) return { kind, label: words, facts: [done] };
  // Pause now reads Pausing, then Paused, never Needs you, while the feature state underneath stays needs_you (Kiln Pause Now, "The Pause Now State").
  const pauseNow = snapshot.liveControl?.pauseNow;
  if (pauseNow && (feature.state === "implementing" || feature.state === "needs_you")) {
    const name = phaseName(pauseNow.activityKey, snapshot);
    if (pauseNow.phase === "paused" && pauseNow.releasedAt) return { kind: "paused", label: words, facts: [done, `Paused ${clockTime(pauseNow.releasedAt, now, { afterWord: true })}`, ago(pauseNow.releasedAt, now)] };
    if (!connected) return { kind: "interrupted", label: `Last known: Pausing ${name}`, facts: [done] };
    const pauseRunning = snapshot.current !== undefined && !snapshot.current.unconfirmed && feature.state === "implementing";
    return { kind: "pausing", label: words, facts: [done], ...(pauseRunning ? {} : { spinning: false }) };
  }
  // A run in its requirements names the stage running with how many stages are done, or the review it waits at and what the wait means (Kiln Requirements Stages AC-STAGE-03).
  const requirements = snapshot.requirements;
  if (requirements && connected && ["implementing", "early_review", "final_review"].includes(feature.state)) {
    const stages = requirements.rows.filter(row => row.key !== "build");
    const counted = stagesDone(snapshot);
    // A review is a planned stop, not a problem: the accent, with what the wait means (mockups 8, 9, 12 and 14).
    if (feature.state === "early_review") return { kind: "review", label: words, facts: [requirements.review?.refreshedAt ? "Your feedback is worked in. No design work has started, and nothing is spent while Kiln waits." : "The PRD is written and refined, and no design work has started. Nothing is spent while Kiln waits."] };
    if (feature.state === "final_review") return { kind: "review", label: words, facts: [requirements.build?.noPhasePlan ? "The requirements are done, but there is no phase plan. Kiln builds from phase documents, so the build can't start yet." : requirements.build?.startRefusal ? "Your feedback is worked in, but Kiln couldn't start the build." : "The requirements are done and the phase plan is written. This is the last stop before the build."] };
    if (requirements.afterFinalFeedback) return { kind: "implementing", label: words, facts: [requirements.afterFinalFeedback === "build" ? "Then Kiln starts the build. You can leave this." : "Then Kiln shows you the final review again."] };
    const waits = snapshot.settings.waitAtEarlyReview?.value !== false;
    const stop = stages.find(row => row.state !== "done" && row.stop && (row.stop === "final" || waits))?.stop;
    return { kind: "implementing", label: words, facts: [counted, ...(stop ? [`Kiln stops next at the ${stop} review`] : [])] };
  }
  switch (feature.state) {
    case "needs_you": {
      const stopped = snapshot.needsYou!;
      const row = (snapshot.activities ?? snapshot.phases).find((phase) => phase.id === stopped.phaseId);
      const which = namedActivity(stopped.phaseId) ? row?.title ?? "Audit" : stopped.phaseId === PR_ID ? "PR" : `Phase ${stopped.phaseId}`;
      const position = snapshot.auditLoops?.position;
      const stoppedFact = `Stopped ${clockTime(stopped.stoppedAt, now, { afterWord: true })}`;
      // A stage is named by where it sits in the plan and its title, never as a phase (mockup 13).
      const stage = activityKeyKind(stopped.phaseId) === "requirements" ? stagePosition(snapshot, stopped.phaseId) : undefined;
      if (activityKeyKind(stopped.phaseId) === "requirements") return { kind: "needs_you", label: "Needs you", facts: [stage ? `${stageOfTotal(stage)} · ${stage.row.title}` : "Requirements stage", stoppedFact] };
      // A merge stop names what it was merging (Kiln After Delivery, mockup state 4).
      if (activityKeyKind(stopped.phaseId) === "merge") return { kind: "needs_you", label: "Needs you", facts: [mergingFact(snapshot), stoppedFact] };
      if (activityKeyKind(stopped.phaseId) === "plan_push") return { kind: "needs_you", label: "Needs you", facts: ["Push the plan", stoppedFact] };
      // The run's own stop belongs to no phase (Kiln Parallel Phases, "The run's stop").
      if (activityKeyKind(stopped.phaseId) === "run") return { kind: "needs_you", label: "Needs you", facts: ["The run", stoppedFact] };
      // An audit's own stop is named by its loop alone; any other stop keeps its name beside the latest loop.
      if (position) return { kind: "needs_you", label: "Needs you", facts: [...(activityKeyKind(stopped.phaseId) === "audit" ? [] : [`${which} · ${row?.title ?? ""}`]), positionText(position), stoppedFact] };
      return { kind: "needs_you", label: "Needs you", facts: [`${which} · ${row?.title ?? ""}`, stoppedFact] };
    }
    case "waiting": {
      if (!connected) return { kind: "interrupted", label: `Last known: ${phaseName(current ?? "", snapshot)}`, facts: [done] };
      const waiting = snapshot.waiting!;
      const row = (snapshot.activities ?? snapshot.phases).find((phase) => phase.id === waiting.phaseId);
      const which = namedActivity(waiting.phaseId) ? row?.title ?? "Audit" : waiting.phaseId === PR_ID ? "PR" : `Phase ${waiting.phaseId}`;
      if (activityKeyKind(waiting.phaseId) === "requirements") { const stage = stagePosition(snapshot, waiting.phaseId); return { kind: "waiting", label: "Waiting for usage", facts: [stage ? `${stageOfTotal(stage)} · ${stage.row.title}` : "Requirements stage", `Waiting since ${limitTime(waiting.since, now)}`] }; }
      // A merge session's wait names the activity as its row does (Kiln After Delivery, mockup state 2).
      if (activityKeyKind(waiting.phaseId) === "merge" || activityKeyKind(waiting.phaseId) === "plan_push") return { kind: "waiting", label: "Waiting for usage", facts: [row?.title ?? "Merge", `Waiting since ${limitTime(waiting.since, now)}`] };
      return { kind: "waiting", label: "Waiting for usage", facts: [`${which} · ${row?.title ?? ""}`, `Waiting since ${limitTime(waiting.since, now)}`] };
    }
    case "paused":
      return { kind: "paused", label: "Paused", facts: [done, ...(snapshot.restartReviewCheckFailed ? [CHECK_FAILED] : [])] };
    case "folder_missing":
      return { kind: "needs_you", label: "Folder missing", facts: ["Nothing is running"] };
    case "complete": {
      // The totals are on the PRD total line, not beside the pill (time totals AC-TOTAL-01).
      const facts = [done];
      if (feature.completedAt) facts.push(`Finished ${clockTime(feature.completedAt, now, { afterWord: true })}`);
      // After delivery (Kiln After Delivery "Display Contract"): Merging while the merge session runs or starts, Merged once GitHub shows every pull request merged.
      const after = snapshot.afterDelivery;
      if (finishedRunWaits(snapshot)) return { kind: "paused", label: words, facts };
      if (!connected && snapshot.continuation?.acceptance?.state === "preparing" && !snapshot.restartReview) return { kind: "interrupted", label: "Last known: Preparing additional work", facts };
      if (after?.merge && after.merge.state !== "done") {
        if (after.merge.state === "interrupted") return { kind: "interrupted", label: words, facts: [...facts, "Interrupted · Resume to carry on"] };
        if (!connected) return { kind: "interrupted", label: `Last known: ${words}`, facts };
        return { kind: "implementing", label: words, facts };
      }
      // Continue's push of the plan: Pushing the plan while its session runs; past Done, the plan check in progress.
      if (after?.planPush && after.planPush.state !== "done" && after.planPush.state !== "accepting") {
        if (after.planPush.state === "interrupted") return { kind: "interrupted", label: words, facts: [done, "Interrupted · Resume to carry on"] };
        if (!connected) return { kind: "interrupted", label: `Last known: ${words}`, facts: [done] };
        return { kind: "implementing", label: words, facts: [done] };
      }
      if (after?.planPush?.state === "accepting") {
        if (!connected) return { kind: "interrupted", label: `Last known: ${words}`, facts: [done] };
        return { kind: "implementing", label: words, facts: [done] };
      }
      if (after && after.pullRequests.length > 0 && after.pullRequests.length === (snapshot.pullRequests ?? []).length && after.pullRequests.every(pull => pull.state === "merged")) return { kind: "complete", label: words, facts };
      return { kind: "complete", label: words, facts };
    }
    default:
      // A review that was on screen when the connection dropped is named as the review, not as a phase.
      if (!connected && (feature.state === "early_review" || feature.state === "final_review")) return { kind: "interrupted", label: `Last known: waiting for your ${feature.state === "final_review" ? "final " : ""}review`, facts: [done] };
      if (!connected) return { kind: "interrupted", label: `Last known: ${current ? phaseName(current, snapshot) : snapshot.requirements ? "requirements" : phaseName("")}`, facts: [done] };
      return { kind: "implementing", label: words, facts: [done, ...(snapshot.restartReviewCheckFailed ? [CHECK_FAILED] : [])] };
  }
}

/** "Merging pull request #218 into develop", or with several, each by repository. */
function mergingFact(snapshot: Snapshot): string {
  const pulls = (snapshot.afterDelivery?.merge?.pullRequests ?? []).map(one => snapshot.pullRequests?.find(pull => pull.repository === one.repository && pull.number === one.number)).filter(pull => pull !== undefined);
  if (pulls.length === 1) return `Merging pull request #${pulls[0]!.number} into ${pulls[0]!.base}`;
  return `Merging ${pulls.map(pull => `${pull.repository} #${pull.number}`).join(" and ")}`;
}

export type RowState = PhaseView["state"] | "interrupted" | "pausing" | "paused" | "unconfirmed";

/**
 * The interrupted visual tone marks a stale row while disconnected. Its words retain the
 * last-known state rather than claiming the attempt stopped (AC-LIVE-02). The activity under
 * Pause now keeps its running pill while its session runs, switches to a non-spinning Pausing pill
 * once its process has ended (Kiln Run It Again AC-LIVE-01), and reads Paused once paused, never
 * Needs you (Kiln Pause Now AC-PAUSE-05).
 */
export function rowState(row: PhaseView, connected: boolean, pauseNow?: PauseNowView): RowState {
  // The merge row of a session held at the restart review reads Interrupted (Kiln After Delivery "Display Contract").
  if (row.interrupted) return "interrupted";
  if (row.unconfirmed) return connected ? "unconfirmed" : "interrupted";
  if (pauseNow && row.id === pauseNow.activityKey) {
    if (pauseNow.phase === "paused") return "paused";
    if (!connected) return "interrupted";
    return row.state === "implementing" ? "implementing" : "pausing";
  }
  return (row.state === "implementing" || row.state === "waiting") && !connected ? "interrupted" : row.state;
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

/**
 * The pull-request session's Done pill: v1's "Opened #218" for one repository, and the count of
 * pull requests for more than one (multi-repo AC-PRS-03).
 */
export function openedLabel(snapshot: Snapshot): string | undefined {
  const pullRequests = snapshot.pullRequests ?? [];
  const merged = snapshot.mergedBranches?.length ?? 0;
  if (merged) return pullRequests.length ? `${plural(pullRequests.length, "PR", "PRs")} ready · ${merged} already merged` : "Already merged";
  if (pullRequests.length === 0) return undefined;
  if (!snapshot.feature.multiRepository) return `Opened #${pullRequests[0]!.number}`;
  return `Opened ${plural(pullRequests.length, "pull request", "pull requests")}`;
}

/** The pill's words for a row; `opened` is the pull-request session's, from `openedLabel`. */
export function rowPill(row: PhaseView, state: RowState, opened: string | undefined, pauseNow?: PauseNowView): string {
  switch (state) {
    case "done":
      // A completion with a waived check reads Complete, its count beside it (waivers AC-WAIVE-10).
      if (preflightPill(row)) return preflightPill(row)!.text;
      if (row.waivedChecks) return "Complete";
      // A push of the plan reads Pushed once origin holds the plan (Kiln After Delivery "Display Contract").
      if (row.kind === "plan_push") return "Pushed";
      return row.id === PR_ID && opened !== undefined ? opened : "Done";
    case "split":
      return `Split into ${(row.splitInto ?? []).join(", ")}`;
    case "implementing":
      return row.kind === "preflight" ? "Checking" : row.kind?.endsWith("audit") ? "Auditing" : "Implementing";
    case "pausing":
      return "Pausing";
    case "interrupted":
      if (row.interrupted) return "Interrupted";
      if (pauseNow && row.id === pauseNow.activityKey && pauseNow.phase === "pausing" && row.state !== "implementing") return "Last known: Pausing";
      return `Last known: ${row.unconfirmed ? CHECKING_SESSION : row.state === "waiting" ? "Waiting for usage" : row.kind === "preflight" ? "Checking" : row.kind?.endsWith("audit") ? "Auditing" : "Implementing"}`;
    case "needs_you":
      return "Needs you";
    case "paused":
      return "Paused";
    case "unconfirmed":
      return CHECKING_SESSION;
    case "waiting":
      return "Waiting for usage";
    case "next":
      return row.skippedByWaiver || row.skippedByLimit ? "Skipped" : "Next";
    default:
      // Skipped under a waived plan problem: not built, counted as closed (AC-WAIVE-04); an audit
      // at a limit of 0 reads Skipped too (Kiln Optional Implementation Steps AC-ZERO-03).
      return row.skippedByWaiver || row.skippedByLimit ? "Skipped" : "Planned";
  }
}

/**
 * The facts beside a row's pill: a Done phase's time and pushed commit, or for a
 * multi-repository PRD how many repositories it pushed to (multi-repo AC-PRS-03); an
 * Implementing phase's time since its session started, and an Interrupted one's time until the
 * view lost Kiln.
 *
 *   rowFacts(done, "done", now)  // "52m · pushed a1c4e09", or "1h 19m · finished by you · pushed to 4 repositories"
 */
export function rowFacts(row: PhaseView, state: RowState, now: number): string | undefined {
  if (state === "done") {
    if (row.sessionStartedAt === undefined || row.doneAt === undefined) return undefined;
    const parts = [row.timing ? timingText(row.timing, now) : shortDuration(Date.parse(row.doneAt) - Date.parse(row.sessionStartedAt))];
    if (row.finishedByPerson) parts.push("finished by you");
    // An audit that added phases can leave items for a person while those phases build (AC-NEUTRAL-03).
    if (row.audit?.personItems) parts.push(row.audit.personItems.waiting ? `${plural(row.audit.personItems.count, "item", "items")} for your review` : `listed ${plural(row.audit.personItems.count, "item", "items")} for you`);
    if (row.pushedRepositoryCount !== undefined) {
      if (row.pushedRepositoryCount > 0) parts.push(`pushed to ${plural(row.pushedRepositoryCount, "repository", "repositories")}`);
    } else if (row.pushedSha) parts.push(`pushed ${row.pushedSha.slice(0, 7)}`);
    return parts.join(" · ");
  }
  if ((state === "implementing" || state === "unconfirmed" || state === "interrupted") && row.sessionStartedAt !== undefined) {
    return row.timing ? timingText(row.timing, now) : shortDuration(sessionClock(row, now) - Date.parse(row.sessionStartedAt));
  }
  return undefined;
}

/**
 * The time a session's own clock has reached: `now`, or where it stood when Kiln stopped being
 * able to tell whether the session runs (Kiln Run It Again AC-LIVE-01).
 */
export function sessionClock(activity: { unconfirmed?: { since: string } } | undefined, now: number): number {
  return activity?.unconfirmed ? Math.min(now, Date.parse(activity.unconfirmed.since)) : now;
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
    Object.assign(copy, { headline: "The audit ended before its work was resolved.", finishTitle: "Finish the assigned audit", finishText: `Kiln checks the audit's report, the plan and Git again.${stop.audit && stop.audit.mainCard !== "reply" ? "" : " Resume continues the audit in its original conversation so it can finish or correct its report."}`, checkAgainText: "Kiln validates the report, current work and retained delivery obligations before continuing automatically.", footnote: stop.resumeOffered ? "Check again checks completion. To continue unfinished audit work, press Resume; your reply is optional." : "A successful process exit does not establish an audit result.", resumeText: "Kiln checks the audit first. If it is unfinished, Resume sends your reply and the saved audit task to the same conversation." });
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
    // After the person's Resume, or at the end of a usage limit, nothing need have been interrupted (usage-limit recovery AC-RESUME-04).
    const line = stop.pressedResume || stop.endedOnItsOwn
      ? `Kiln couldn’t resume this session${stop.pressedResume ? " when you pressed Resume" : ""}. ${stop.stoppedAtIsLastOutput ? "Its last output was" : "It had stopped"} at ${when}. ${stop.finalMessage === undefined ? "These are the last lines it wrote." : "This is how the session ended."}`
      : `Kiln was interrupted ${stop.stoppedAtIsLastOutput ? "" : `at ${when} `}while this session was working, and couldn’t resume it.${stop.stoppedAtIsLastOutput ? ` Its last output was at ${when}.` : ""} These are the last lines it wrote.`;
    return {
      ...copy,
      line,
      showFacts: false,
      // A stopped audit's conversation that can be reopened after all has its resume command back (Kiln Run It Again AC-PAGE-06).
      ...(stop.audit?.mainCard === "reply" && stop.resumeCommand !== undefined ? {} : { firstStep: "fresh" as const, freshLink: false }),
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
