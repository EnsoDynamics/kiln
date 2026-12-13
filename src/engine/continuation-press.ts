// A press of Continue on a finished run, judged against the offer just read (Kiln Pick Up Work Built
// by Hand AC-PICKUP-06; technical design, "Continue on a Branch"): what the pressed offer showed as a
// Start preview, so Run Restart's pause and its note apply unchanged, and what a branch acceptance
// must still find before and after its setup.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { readContinuationProposal, type ContinuationProposal } from "./continuation-readiness.js";
import type { CompletedPlanCheck } from "./completed-plan-discovery.js";
import { sourceBranch, type ContinuationAcceptance } from "./continuation-state.js";
import type { FinishedStartFrom, StartFromChoice } from "./finished-start-from.js";
import { sameChoice } from "./new-phases-wording.js";
import type { StartPreview } from "./start-from.js";
import { comparable } from "./worktree-setup.js";

/** The offer a page showed, from its retained file; undefined when the file is gone, which reads as a page out of date. */
export function pressedOffer(directory: string, id: string): ContinuationProposal | undefined {
  return existsSync(join(directory, "continuation-proposals", `${id}.json`)) ? readContinuationProposal(directory, id) : undefined;
}

/**
 * An offer as the Start preview `startPause` and `startedFromNote` compare: the mode, the branch, and
 * each repository's tip and worktree. A repository without the branch gives no tip, so a moved base
 * never pauses a press.
 */
export function offerPreview(proposal: ContinuationProposal): StartPreview {
  const branch = sourceBranch(proposal);
  const prd = proposal.repositories[0]!;
  const view = proposal.branchView;
  return {
    from: branch === undefined ? "new" : "existing", branch: branch ?? "", bringUpToDate: false, previewId: proposal.id, closedCount: view?.closedCount ?? 0,
    ...(branch === undefined ? {} : { planSource: { kind: "branch", branch, sha: proposal.source!.revision } }),
    ...(view?.workspaceFolder ? { workspaceFolder: view.workspaceFolder } : {}),
    ...(proposal.added[0] ? { startAt: { id: proposal.added[0].id, title: proposal.added[0].title } } : {}),
    repositories: proposal.repositories.map(repository => {
      const seen = view?.repositories.find(one => one.name === repository.name);
      return {
        name: repository.name, kind: repository === prd ? "prd" : "named", mainCheckoutPath: repository.path, github: repository.identity, baseBranch: repository.baseBranch, baseTip: repository.baseRevision,
        hasBranch: seen?.hasBranch === true, qualifies: false, ...(seen?.hasBranch && repository.startsAt ? { tip: repository.startsAt.revision } : {}),
        ...(seen?.worktreePath ? { worktree: { path: seen.worktreePath, adopted: true } } : {}),
        ...(seen?.pullRequest !== undefined ? { pullRequest: { number: seen.pullRequest, url: "" } } : {}),
      };
    }),
  };
}

/** “feature/gift-cards isn’t offered under Start from. Choose feature/return-labels or a new branch from the base.” */
export function notOfferedLine(choice: StartFromChoice, startFrom: FinishedStartFrom | undefined): string {
  const named = "branch" in choice ? choice.branch : "A new branch from the base";
  const offered = (startFrom?.choices ?? []).map(one => "branch" in one ? one.branch : "a new branch from the base");
  if (!offered.length) return `${named} isn’t offered: no branch holds later work on this PRD, so there is no choice under Start from.`;
  return `${named} isn’t offered under Start from. Choose ${offered.length === 1 ? offered[0] : `${offered.slice(0, -1).join(", ")} or ${offered.at(-1)}`}.`;
}

/** Whether a check read the start asked for. A new branch from the base is every check's source where no branch holds later work. */
export function readsChoice(check: CompletedPlanCheck, choice: StartFromChoice): boolean {
  const startFrom = check.result?.startFrom;
  return startFrom ? sameChoice(startFrom.selected, choice) : !("branch" in choice) && check.result?.source.kind !== "branch";
}

/**
 * Why a branch acceptance can't go on, judged from a fresh check of its branch, or undefined when it
 * can. New commits on the base, a pull request, file counts and the worktrees Kiln made don't matter;
 * a moved branch, plan, repository or setting does, and so does a moved base under an early-merge grant.
 */
export function branchAcceptanceProblem(acceptance: ContinuationAcceptance, check: CompletedPlanCheck): string | undefined {
  const branch = sourceBranch(acceptance.proposal)!;
  const now = check.result?.proposal;
  const changed = (what: string) => `${what} Review the refreshed offer for a fresh choice; nothing in Git was removed.`;
  if (check.status === "failed") return check.errors.join(" ");
  if (!now || sourceBranch(now) !== branch) return changed(`${branch} no longer holds later work on this PRD.`);
  if (check.status !== "available" || now.readiness !== "ready") return now.problems.join(" ") || changed(`${branch} isn’t ready to continue.`);
  if (now.candidateDigest !== acceptance.proposal.candidateDigest) return changed(`This PRD’s documents on ${branch} changed.`);
  if (now.settingsDigest !== acceptance.proposal.settingsDigest) return changed("The run’s settings changed.");
  if (now.repositories.length !== acceptance.repositories.length) return changed("The repositories this PRD names changed.");
  for (const entry of acceptance.repositories) {
    const repository = now.repositories.find(one => one.name === entry.name);
    if (!repository || repository.identity !== entry.github || comparable(repository.path) !== comparable(entry.mainCheckoutPath) || repository.baseBranch !== entry.baseBranch) return changed("The repositories this PRD names changed.");
    const seen = now.branchView?.repositories.find(one => one.name === entry.name);
    if (entry.runStartCommit !== undefined) { if (!seen?.hasBranch || repository.startsAt?.revision !== entry.runStartCommit) return changed(`${branch} moved in ${entry.shortName ?? entry.name}.`); }
    // A branch Kiln is cutting new is either not there yet or just as Kiln made it.
    else if (seen?.hasBranch && (repository.startsAt?.revision !== entry.baseCommit || !seen.worktreePath || comparable(seen.worktreePath) !== comparable(entry.worktreePath))) return changed(`${branch} was made in ${entry.shortName ?? entry.name} by someone else.`);
  }
  if (acceptance.pendingAuthorityId && now.scopeDigest !== acceptance.proposal.scopeDigest) return changed("The base moved, so the early merges authorized for this offer no longer apply.");
  return undefined;
}
