/**
 * The words of the two answers Kiln gives when it looks for new phases on a finished run (Kiln After
 * Delivery AC-BACK-01, AC-BACK-03, AC-BACK-04; mockup state 5), shared by the page, the terminal
 * and `kiln status`. Free of Node imports: the page renders it too.
 */
import { byHandText } from "../audit/audit-names.js";
import type { CompletedPlanResult, ContinueLabel } from "./completed-plan-discovery.js";
import type { ContinuationProposal } from "./continuation-readiness.js";
import type { BranchStart, StartFromChoice } from "./finished-start-from.js";

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const count = (n: number) => WORDS[n] ?? String(n);
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const fileName = (path: string, prdDirectory: string) => path.startsWith(`${prdDirectory}/`) ? path.slice(prdDirectory.length + 1) : path;

/** "2 phases were added to this PRD after Kiln finished it". */
export function addedHeading(n: number): string {
  return `${n} ${n === 1 ? "phase was" : "phases were"} added to this PRD after Kiln finished it`;
}

/** The branch a result reads, when it isn't the base's plan (Kiln Pick Up Work Built by Hand AC-PICKUP-01). */
export const branchOf = (result: Pick<CompletedPlanResult, "source">): string | undefined => result.source.kind === "branch" ? result.source.branch : undefined;

/** Whether a result offers Continue: phases to build, or, on a branch, phases added or changed there (AC-PICKUP-01). */
export const offersContinue = (result: Pick<CompletedPlanResult, "added" | "addedSinceRun" | "changedPhases"> | undefined): boolean => !!result && (result.added.length > 0 || !!result.addedSinceRun?.length || !!result.changedPhases?.length);

/** Whether phases were added since the run: built on the branch or not, or, from the base, left to build. */
export const phasesAdded = (result: Pick<CompletedPlanResult, "added" | "addedSinceRun"> | undefined): boolean => !!(result?.addedSinceRun ?? result?.added)?.length;

/** The heading over an offer: the phases added since the run, closed on the branch or not, or that the plan changed when none was added. */
export function offerHeading(result: Pick<CompletedPlanResult, "added" | "addedSinceRun" | "changedPhases">): string {
  const added = (result.addedSinceRun ?? result.added).length;
  return added || !result.changedPhases?.length ? addedHeading(added) : "This PRD’s phase plan changed after Kiln finished it";
}

/**
 * What an offer lists, each as its name and what follows it: the phases added since the run, or the
 * phase documents the branch changed, then each audit counted from work done by hand.
 *
 *   offerRows(result)
 *   // [{ name: "Phase 5 · Return labels", says: "closed on feature/return-labels" },
 *   //  { name: "Delivery audit", says: "run by hand · Dec 11 · “docs(returns): delivery audit complete (whole PRD)” · Done", commit: "4c1e…" }]
 */
export function offerRows(result: Pick<CompletedPlanResult, "added" | "addedSinceRun" | "changedPhases" | "countedByHand" | "source">): { name: string; says: string; commit?: string }[] {
  const named = (phase: { id: string; title: string }) => `Phase ${phase.id} · ${phase.title}`;
  const added = result.addedSinceRun ?? result.added;
  return [
    ...added.map(phase => ({ name: named(phase), says: "closedOn" in phase && phase.closedOn ? `closed on ${phase.closedOn}` : "planned, not built" })),
    ...(added.length ? [] : result.changedPhases ?? []).map(phase => ({ name: named(phase), says: `${phase.change} on ${result.source.branch}` })),
    ...(result.countedByHand ?? []).map(audit => { const text = byHandText(audit); return { name: audit.kind === "delivery_audit" ? "Delivery audit" : "Test audit", says: `${text[0]!.toLowerCase()}${text.slice(1)} · Done`, commit: audit.commit }; }),
  ];
}

const STEPS = { delivery_audit: "the delivery audit", test_audit: "the test audit", pull_request: "the pull request" } as const;
/** “Continue with 2 phases”, or, with every phase closed on the branch, “Continue with the test audit”. */
export const continueWords = (label: ContinueLabel): string => `Continue with ${label.kind === "step" ? STEPS[label.step] : `${label.count} ${label.count === 1 ? "phase" : "phases"}`}`;
/** The label of a result saved before results carried one. */
export const labelOfOffer = (result: Pick<CompletedPlanResult, "added" | "continueLabel">): ContinueLabel => result.continueLabel ?? { kind: "phases", count: result.added.length };

const commitsAhead = (n: number) => `${n} ${n === 1 ? "commit" : "commits"} not on origin yet`;
/** One choice under Start from: “feature/return-labels · 3 commits not on origin yet”, “A new branch from develop”. */
export function choiceWords(choice: BranchStart | { newFromBase: true }, baseBranch: string): string {
  if (!("branch" in choice)) return `A new branch from ${baseBranch}`;
  return [choice.branch, ...(choice.aheadOfOrigin ? [commitsAhead(choice.aheadOfOrigin)] : []), ...(choice.available ? [] : [`unavailable: ${choice.reason ?? "Kiln couldn’t read it"}`])].join(" · ");
}
/** Whether two choices under Start from name the same start. */
export const sameChoice = (one: StartFromChoice, other: StartFromChoice): boolean => "branch" in one ? "branch" in other && one.branch === other.branch : !("branch" in other);

/** “Worktree: ~/code/return-labels · 2 other uncommitted files”: the PRD's own files are named apart, since Continue waits for those. */
export function worktreeLine(choice: Pick<BranchStart, "worktree" | "uncommittedCount" | "prdUncommitted">): string | undefined {
  if (!choice.worktree) return undefined;
  const n = choice.uncommittedCount;
  return `Worktree: ${choice.worktree}${n ? ` · ${n} ${choice.prdUncommitted.length ? "other " : ""}uncommitted ${n === 1 ? "file" : "files"}` : ""}`;
}

/**
 * Where Kiln works on the branch and how the work ends (AC-PICKUP-01, AC-PICKUP-02). `early`: this
 * run may merge early into approved branches, so nothing is said of merging.
 */
export function branchNote(proposal: Pick<ContinuationProposal, "repositories" | "branchView">, branch: string, aheadOfOrigin: number, early = false): string {
  const [prd, ...others] = proposal.repositories;
  const base = prd!.baseBranch;
  const onlyOnOrigin = proposal.branchView?.repositories.find(one => one.name === prd!.name)?.ref === "origin";
  const where = onlyOnOrigin ? `Kiln works on ${branch} as it is on origin, and pushes to it there.`
    : `Kiln works on ${branch} as it is on this machine and pushes it to ${branch} on origin${aheadOfOrigin ? `, including the ${aheadOfOrigin === 1 ? "commit" : `${aheadOfOrigin} commits`} not on origin yet` : ""}.`;
  const oneBase = others.every(one => one.baseBranch === base);
  const ends = others.length ? `The work ends with that branch’s pull request in each repository it changed${oneBase ? `, into ${base}` : ""}.` : `The work ends with that branch’s pull request into ${base}.`;
  return `${where} ${ends}${early ? "" : ` Nothing is merged or pushed to ${oneBase ? base : "a base branch"}.`}`;
}

/** Where the phases came from: the commit that added them, or committed on this machine and not pushed. */
export function originLine(result: Pick<CompletedPlanResult, "origin" | "source">): string | undefined {
  const origin = result.origin;
  if (!origin) return undefined;
  if (origin.kind === "unpushed") return `These documents are committed on this machine’s ${result.source.branch} but not pushed. Continue pushes them first.`;
  return `Added on ${when(origin.committedAt).replace(", ", " at ")}, in commit ${origin.revision.slice(0, 7)} “${origin.subject}”.`;
}

/**
 * The Merged card's line for no new phases (Kiln After Delivery AC-WAIT-03, mockup state 3):
 * "No new phases found. Kiln checked develop at 3:19 PM.", with the date when it was not today.
 */
export function noNewPhasesInCardLine(branch: string, iso: string, now = new Date()): string {
  const at = new Date(iso);
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const today = at.toDateString() === now.toDateString();
  return `No new phases found. Kiln checked ${branch} ${today ? "" : `on ${at.toLocaleDateString("en-US", { month: "short", day: "numeric" })} `}at ${time}.`;
}

/** "Last checked Dec 12 at 9:40 AM." */
export const lastCheckedLine = (iso: string): string => `Last checked ${when(iso).replace(", ", " at ")}.`;

/** What Continue does (AC-BACK-04). */
export function continueLine(n: number, baseBranch: string): string {
  return `Continue builds only ${n === 1 ? "this phase" : `these ${count(n)} phases`}, on a new branch from ${baseBranch}, and ends with a new pull request.`;
}

/** The line for a main checkout on another branch (AC-BACK-03). */
export function notReadLine(result: Pick<CompletedPlanResult, "notRead" | "source">): string | undefined {
  return result.notRead ? `The main checkout is on ${result.notRead.branch}, so Kiln read the plan from origin/${result.source.branch} only.` : undefined;
}

/** The line naming this PRD's documents with uncommitted edits, which Kiln did not read (AC-BACK-03). */
export function uncommittedLine(result: Pick<CompletedPlanResult, "uncommitted">, prdDirectory: string): string | undefined {
  const names = result.uncommitted.map(path => fileName(path, prdDirectory));
  if (!names.length) return undefined;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${list} ${names.length === 1 ? "has" : "have"} edits in your main checkout that aren’t committed. Kiln didn’t read them.`;
}

/**
 * The terminal's and `kiln status`'s sentence for unfinished phases:
 * "2 phases were added to this PRD after Kiln finished it: 5, 6, in commit a41c0d2 “Plan the return labels” on origin/develop (Nov 24, 2:10 PM)."
 */
export function addedSentence(result: Pick<CompletedPlanResult, "added" | "addedSinceRun" | "changedPhases" | "origin" | "source">): string {
  const branch = branchOf(result);
  const added = result.addedSinceRun ?? result.added;
  if (branch && !added.length) return `${offerHeading(result)}, on ${branch}. No phase was added.`;
  const ids = added.map(phase => phase.id).join(", ");
  const origin = result.origin;
  const where = branch ? `, on ${branch}` : !origin ? "" : origin.kind === "unpushed" ? `, committed on this machine's ${result.source.branch} and not pushed; Continue pushes them first` : `, in commit ${origin.revision.slice(0, 7)} “${origin.subject}” on origin/${result.source.branch} (${when(origin.committedAt)})`;
  return `${addedHeading(added.length)}: ${ids}${where}.`;
}

/** What `kiln continue-with-phases` would do next: "to build them", "to build the phase left", "to go on to the test audit". */
export function commandPurpose(result: Pick<CompletedPlanResult, "added" | "addedSinceRun" | "continueLabel">): string {
  const label = labelOfOffer(result);
  if (label.kind === "step") return `to go on to ${STEPS[label.step]}`;
  const left = result.added.length;
  return (result.addedSinceRun ?? result.added).length > left || !left ? `to build the ${left === 1 ? "phase" : `${count(left)} phases`} left` : `to build ${left === 1 ? "it" : "them"}`;
}
