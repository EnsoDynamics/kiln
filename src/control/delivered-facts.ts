/**
 * What `kiln status` shows of a finished run (Kiln Deliver When Audit Loops Run Out AC-LEFT-02,
 * AC-BOT-02): each kind's loops used against its limit in force, **For you** with each line word for
 * word and any Waived tag after it, each pull request's address, and the offer to continue when the
 * finished page's check found new phases. The JSON carries the same objects the page reads; the text
 * prints the loop line, then **For you** (first when it lists a critical finding), then the offer.
 *
 *   deliveredFacts(view.delivered, record)
 *   // { loops: { delivery: { used: 4, limit: 4 }, … }, forYou: { items: [{ id, kind, words, line, … }], afterDelivery: [] }, pullRequests: [{ repository, number, url }] }
 */
import { repositoryDetails } from "../engine/plan-repositories.js";
import { loopsUsedText, recordedAuditName } from "../audit/audit-names.js";
import { isCritical, waivedTagText } from "../audit/for-you.js";
import type { ClosingAudits } from "../state/audit-loops.js";
import { PR_PHASE_KEY, type PrdRecord } from "../state/records.js";
import { isPreflightKey, planPushKey } from "../state/activity-keys.js";
import { PREFLIGHT_TITLE } from "../engine/preflight.js";
import type { CompletedPlanCheck, CompletedPlanResult, ContinueLabel } from "../engine/completed-plan-discovery.js";
import { deliveryWaiting, latestPlanPush, presentReadings } from "../engine/delivery-reading.js";
import { baseBranchLines, baseBranchText } from "../engine/base-branch-sync.js";
import { listed } from "../engine/parallel-view.js";
import { branchOf, choiceWords, continueWords, offerRows, sameChoice, worktreeLine } from "../engine/new-phases-wording.js";
import { displayPath } from "../engine/worktree-setup.js";
import { formatCompletedPlanCheck } from "../underway-output.js";
import type { Snapshot } from "../engine/snapshot.js";
import { projectRef } from "./waiver-facts.js";

/** "Final delivery", "Delivery audit", "Phase 3": the activity a Waived tag names. */
function activityName(record: Pick<PrdRecord, "completionAudits" | "auditLoops" | "settings">, key: string): string {
  const audit = record.completionAudits?.activities.find(one => `audit-${one.activityId}` === key);
  return key === PR_PHASE_KEY ? "Final delivery" : audit ? recordedAuditName(record, audit).title : isPreflightKey(key) ? PREFLIGHT_TITLE : `Phase ${key}`;
}

/** A finished run's facts in `kiln status` JSON. */
export function deliveredFacts(delivered: NonNullable<Snapshot["delivered"]>, record: Pick<PrdRecord, "completionAudits" | "auditLoops" | "settings"> & Partial<Pick<PrdRecord, "repository" | "repositories" | "plan">>): Record<string, unknown> {
  // Each pull request's repository stays its name and gains its label (find repositories anywhere "kiln status --json").
  const details = record.repository && record.repositories ? repositoryDetails({ repository: record.repository, repositories: record.repositories, ...(record.plan ? { plan: record.plan } : {}) }) : [];
  return {
    loops: delivered.loops,
    forYou: {
      items: delivered.forYou.items.map(item => ({
        id: item.id, kind: item.kind, words: item.words, line: item.line, problem: item.problem, action: item.action, waits_on: item.waitsOn ?? null, criterion: item.criterion ?? null,
        ...(item.waiver ? { waived: projectRef(item.waiver), waived_tag: waivedTagText(item.waiver, activityName(record, item.waiver.activityKey)) } : {}),
      })),
      afterDelivery: delivered.forYou.afterDelivery,
    },
    pullRequests: delivered.pullRequests.map(pull => ({ ...pull, label: details.find(detail => detail.name === pull.repository)?.label ?? pull.repository })),
  };
}

/**
 * The finished page's check and offer as `kiln status` shows them (Kiln Deliver When Audit Loops Run
 * Out AC-BOT-02; Kiln After Delivery AC-BOT-02): the latest check's status and time, the pull request
 * the delivery waits on, the answer with where its phases came from, and `summary`, the terminal's
 * words for it.
 */
export function continuationFacts(check: CompletedPlanCheck, prdDirectory = ""): Record<string, unknown> {
  const result = check.status === "failed" || check.status === "checking" ? undefined : check.result;
  const proposal = result?.proposal;
  return {
    check: { status: check.status, attemptedAt: check.attemptedAt, lastSuccessfulAt: check.lastSuccessfulAt ?? null, errors: check.errors },
    summary: formatCompletedPlanCheck(check, prdDirectory),
    ...(check.awaitingMerge ? { waiting: { repository: check.awaitingMerge.repository, number: check.awaitingMerge.number, url: check.awaitingMerge.url, baseBranch: check.awaitingMerge.baseBranch, closed: check.awaitingMerge.closed } } : {}),
    ...(result ? { answer: { source: result.source, notRead: result.notRead ?? null, uncommitted: result.uncommitted, origin: result.origin ?? null, phases: result.added.map(phase => ({ id: phase.id, title: phase.title })),
      // Start from and what its selected branch holds (Kiln Pick Up Work Built by Hand AC-PICKUP-07).
      ...(result.startFrom ? { startFrom: result.startFrom } : {}), ...(result.addedSinceRun ? { addedSinceRun: result.addedSinceRun } : {}), ...(result.changedPhases ? { changedPhases: result.changedPhases } : {}), ...(result.countedByHand ? { countedByHand: result.countedByHand } : {}) } } : {}),
    ...(proposal ? { proposal: { id: proposal.id, readiness: proposal.readiness, phases: proposal.added.map(phase => ({ id: phase.id, title: phase.title })), problems: proposal.problems, ...(result!.continueLabel ? { continueLabel: result!.continueLabel } : {}), ...(branchOf(result!) === undefined ? {} : { baseBranch: proposal.repositories[0]!.baseBranch }) } } : {}),
  };
}

/** What GitHub last showed of a finished run's pull requests, and whether the delivery waits to merge (Kiln After Delivery AC-BOT-02). */
export function afterDeliveryFacts(record: PrdRecord, view?: import("../engine/snapshot.js").AfterDeliveryView): Record<string, unknown> | null {
  if (!record.completedAt || !record.afterDelivery) return null;
  // A live controller's view adds the merge offer and the merge activity's state (Kiln After Delivery AC-BOT-02).
  if (view) return { ...view, readError: view.readError ?? null, merge: view.merge ?? null, planPush: view.planPush ?? null, baseBranches: view.baseBranches ?? [] };
  const { readError, merge } = record.afterDelivery;
  const push = latestPlanPush(record);
  const pushKey = push ? planPushKey(push.operationId) : "";
  // The same for the latest push of the plan: past Done it is accepting until its check decides.
  const planPush = push ? { key: pushKey, state: push.closedAt ? "done" : push.doneAt ? "accepting" : record.phases[pushKey]?.stop || record.billing?.hold?.phaseKey === pushKey ? "stopped" : record.phases[pushKey]?.wait ? "waiting" : "interrupted", proposalId: push.proposalId } : null;
  // With no Kiln running nothing runs: an open merge with no stop or wait was interrupted, and the next `kiln run` holds it (Kiln After Delivery, "Ctrl+C and restart").
  return { pullRequests: presentReadings(record).map(({ headSha: _head, ...row }) => { void _head; return row; }), readError: readError ? { at: readError.at, problem: readError.problem } : null, waiting: deliveryWaiting(record) ?? null, merge: merge ? { state: merge.closedAt ? "done" : record.phases.merge?.stop || record.billing?.hold?.phaseKey === "merge" ? "stopped" : record.phases.merge?.wait ? "waiting" : "interrupted", ...(merge.doneAt ? { doneAt: merge.doneAt } : {}), ...(merge.summary !== undefined ? { summary: merge.summary } : {}), pullRequests: merge.pullRequests } : null, planPush, baseBranches: baseBranchLines(record.afterDelivery.baseBranches, (record.pullRequests ?? []).length > 1) };
}

interface AfterDeliveryJson { pullRequests: { repository: string; number: number; state: string; mergedAt?: string; mergeCommit?: string; conflicts?: true }[]; offer?: { kind: string; available: boolean; note?: string; line?: string; reason?: string }; merge: { state: string; summary?: string } | null; planPush?: { state: string; pushed?: true } | null; baseBranches?: { line: string; command?: string }[] }

/** `kiln status` text for Continue's push of the plan while it is open (Kiln After Delivery AC-BOT-02). */
const PUSH_TEXT: Record<string, string> = {
  running: "Pushing the plan: the push session is running.",
  unconfirmed: "Pushing the plan: Kiln is checking whether the push session is still running.",
  stopped: "Pushing the plan: the push session stopped before pushing the plan; it needs you.",
  interrupted: "Pushing the plan, interrupted: resume with kiln continue.",
  waiting: "Pushing the plan: the push session is waiting for usage.",
  accepting: "Pushing the plan: pushed. Kiln is checking for new phases again before it starts the build.",
};
/** The plan is pushed, and what comes after it waits for Resume Kiln (Kiln Run It Again AC-HOLD-03). */
const PUSHED_WAITS = "Pushing the plan: pushed. Run kiln continue to have Kiln check for new phases again and start the build.";

/**
 * `kiln status` text for the merge (Kiln After Delivery AC-BOT-02), in the page's words: merging,
 * a stopped merge session, merged with each merge commit and the session's summary, or the offer.
 * `header`: the run's state in its header's words, which says when Kiln is about to merge by itself.
 */
export function afterDeliveryText(after: AfterDeliveryJson | null | undefined, multiRepository: boolean, header?: string): string | undefined {
  if (!after) return undefined;
  if (after.planPush && PUSH_TEXT[after.planPush.state]) return after.planPush.state === "interrupted" && after.planPush.pushed ? PUSHED_WAITS : PUSH_TEXT[after.planPush.state];
  const name = (pull: { repository: string; number: number }) => `${multiRepository ? `${pull.repository} ` : ""}#${pull.number}`;
  const merged = after.pullRequests.filter(pull => pull.state === "merged");
  if (after.merge?.state === "done" || after.pullRequests.length > 0 && merged.length === after.pullRequests.length) {
    return [`Merged: ${merged.map(pull => `${name(pull)} at ${pull.mergedAt} (merge ${pull.mergeCommit?.slice(0, 7)})`).join(" · ")}`, ...(after.merge?.summary ? [`The merge session's summary: ${after.merge.summary}`] : []), ...(after.baseBranches ?? []).map(baseBranchText)].join("\n");
  }
  if (after.merge) return after.merge.state === "stopped" ? "Merging: the merge session stopped before merging; it needs you." : after.merge.state === "interrupted" ? "Merging, interrupted: resume with kiln continue." : after.merge.state === "waiting" ? "Merging: the merge session is waiting for usage." : after.merge.state === "unconfirmed" ? "Merging: Kiln is checking whether the merge session is still running." : "Merging: the merge session is running.";
  if (header === "Merging") return "Merging: Kiln starts the merge session by itself.";
  // What the run waits for, as its header names it (Kiln Follow Your Run UI AC-JOURNEY-04).
  const closed = after.pullRequests.filter(pull => pull.state === "closed");
  const waiting = closed.length ? closed : after.pullRequests.filter(pull => pull.state !== "merged");
  const needs = waiting.length ? `Needs you: ${closed.length ? "reopen" : "merge"} ${listed(waiting.map(name))}.` : undefined;
  const offered = offerText(after.offer);
  return [needs, offered].filter(Boolean).join("\n") || undefined;
}

function offerText(offer: AfterDeliveryJson["offer"]): string | undefined {
  if (offer?.note) return `Merge with the agent${offer.available ? "" : ` (unavailable: ${offer.reason})`}: ${offer.note} Run kiln merge to start it.`;
  return offer?.line;
}

interface DeliveredJson { loops: ClosingAudits; forYou: { items: { kind: string | null; line: string; waived_tag?: string }[]; afterDelivery: string[] }; pullRequests: { repository: string; label?: string; number: number; url: string }[] }

/** `kiln status` text for a finished run: the loop line and each pull request, with **For you** first when it lists a critical finding. */
export function deliveredText(delivered: DeliveredJson | null | undefined, multiRepository: boolean): string | undefined {
  if (!delivered) return undefined;
  const loops = `Closing audits: ${loopsUsedText(delivered.loops)}`;
  const pulls = delivered.pullRequests.map(pull => `Pull request${multiRepository ? ` (${pull.label ?? pull.repository})` : ""}: ${pull.url}`);
  const lines = [...delivered.forYou.items.map(item => `  - ${item.line}${item.waived_tag ? ` (Waived: ${item.waived_tag})` : ""}`), ...delivered.forYou.afterDelivery.map(action => `  - ${action}`)];
  const forYou = lines.length ? ["For you:", ...lines].join("\n") : undefined;
  const critical = delivered.forYou.items.some(isCritical);
  return (critical ? [forYou, loops, ...pulls] : [loops, ...pulls, forYou]).filter(Boolean).join("\n");
}

interface ContinuationJson { check: { status: string; attemptedAt?: string; lastSuccessfulAt: string | null; errors: string[] }; summary?: string;
  answer?: Pick<CompletedPlanResult, "source" | "startFrom" | "addedSinceRun" | "changedPhases" | "countedByHand">;
  proposal?: { id: string; readiness: string; phases: { id: string; title: string }[]; problems: string[]; continueLabel?: ContinueLabel; baseBranch?: string } }

/** `kiln status` text for the finished page's check for new phases: the terminal's words for its answer, then the offer to continue. */
export function continuationText(continuation: ContinuationJson | null | undefined): string | undefined {
  if (!continuation) return undefined;
  const { check, proposal } = continuation;
  const lines = [`Check for new phases: ${check.status}${check.attemptedAt ? ` at ${check.attemptedAt}` : ""}`];
  if (continuation.summary) lines.push(`  ${continuation.summary}`);
  else for (const error of check.errors) lines.push(`  ${error}`);
  const answer = continuation.answer;
  if (answer?.startFrom) {
    lines.push("Start from:");
    for (const choice of answer.startFrom.choices) {
      const selected = sameChoice(choice, answer.startFrom.selected);
      lines.push(`  ${selected ? "*" : "-"} ${choiceWords(choice, proposal?.baseBranch ?? answer.source.branch)}${selected ? " (selected)" : ""}`);
      const worktree = selected && "branch" in choice ? worktreeLine({ ...choice, ...(choice.worktree ? { worktree: displayPath(choice.worktree) } : {}) }) : undefined;
      if (worktree) lines.push(`    ${worktree}`);
    }
  }
  // What the page lists on the branch: each phase closed, left or changed there, and each audit run by hand with its commit.
  if (answer && branchOf(answer)) for (const row of offerRows({ ...answer, added: [] })) lines.push(`  ${row.name} · ${row.says}${row.commit ? ` (${row.commit.slice(0, 7)})` : ""}`);
  const label = proposal?.continueLabel ?? (proposal?.phases.length ? { kind: "phases" as const, count: proposal.phases.length } : undefined);
  if (proposal && label) {
    lines.push(`${continueWords(label)} (${proposal.readiness}), proposal ${proposal.id}${proposal.phases.length || proposal.problems.length ? ":" : ""}`);
    for (const phase of proposal.phases) lines.push(`  - Phase ${phase.id}: ${phase.title}`);
    for (const problem of proposal.problems) lines.push(`  Problem: ${problem}`);
  }
  return lines.join("\n");
}
