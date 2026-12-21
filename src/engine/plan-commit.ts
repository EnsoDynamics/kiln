// The commit a parallel run's plan is read at (Kiln Parallel Phases, "The plan"): the feature
// branch in the PRD's repository, at whichever of the local tip and origin's contains the other.

import type { RepositoryEntry } from "../state/records.js";
import { CHECK_NAMES, readOriginWithRetry } from "./checks.js";
import { readPhaseFiles } from "./completed-plan-sources.js";
import { ensureObjects, gitError, isAncestor, localBranchCommit, shortSha } from "./git-reads.js";
import { divergedProblem, originProblem, type BranchProblem, type WorkspaceContext } from "./phase-workspace.js";
import { planFromFiles } from "./plan-reading.js";
import { uncommittedFiles } from "./start-from.js";
import { expandHome, SETUP_TIMEOUT_MS } from "./worktree-setup.js";

/** `origin` is origin's feature tip, absent while origin has no such branch. */
export type PlanCommit = { ok: true; revision: string; origin?: string } | { ok: false; problem: BranchProblem };

/**
 * Chooses the commit to read the plan at: the tip that contains the other, the local tip while
 * origin has no such branch, or a stop of the whole run when neither contains the other.
 *
 *   await choosePlanCommit(context, prdEntry)  // { ok: true, revision: "9c3e01b…", origin: "9c3e01b…" }
 */
export async function choosePlanCommit(context: WorkspaceContext, prd: RepositoryEntry): Promise<PlanCommit> {
  const label = context.labelOf(prd.name);
  const main = expandHome(prd.mainCheckoutPath);
  const read = await readOriginWithRetry(context, { mainCheckoutPath: main, worktreePath: main });
  if (!read.ok) return { ok: false, problem: originProblem(label, read.error) };
  const local = await localBranchCommit(context.git, main, context.branch);
  if (local === undefined) return { ok: false, problem: { check: { name: CHECK_NAMES.featureBranch, passed: false, facts: [`${label}: ${context.branch} has no commit in the PRD's worktree`] } } };
  const origin = read.commit;
  if (origin === undefined) return { ok: true, revision: local };
  if (origin !== local) {
    const failed = await ensureObjects(context.git, main, origin, SETUP_TIMEOUT_MS);
    if (failed) return { ok: false, problem: originProblem(label, gitError(failed)) };
    if (await isAncestor(context.git, main, local, origin)) return { ok: true, revision: origin, origin };
    if (!await isAncestor(context.git, main, origin, local)) return { ok: false, problem: divergedProblem(label, context.branch, local, origin) };
  }
  return { ok: true, revision: local, origin };
}

/** What shows that a phase closed outside the run is finished: where its work is on origin, or the facts that say it isn't. */
export type ExternalCloseProof = { ok: true; shas: Record<string, string> } | { ok: false; facts: string[] };

/**
 * A phase whose Closed line the run didn't write, when the plan is read at a commit: its line must
 * be in origin's feature branch, nothing may be uncommitted in the PRD's worktrees, and each other
 * repository must have its feature branch on origin or nothing of its own yet.
 */
export async function proveClosedOutside(context: WorkspaceContext, input: { phaseId: string; prd: RepositoryEntry; repositories: readonly RepositoryEntry[]; directory: string; commit: { revision: string; origin?: string } }): Promise<ExternalCloseProof> {
  const { git, branch } = context;
  const { prd, commit } = input;
  const main = expandHome(prd.mainCheckoutPath);
  const published = commit.origin === undefined ? undefined : planFromFiles(await readPhaseFiles(git, main, input.directory, commit.origin), input.directory);
  if (commit.origin === undefined || commit.origin !== commit.revision && !(published?.ok && published.plan.phases.some(phase => phase.id === input.phaseId && phase.closed))) return { ok: false, facts: [`${shortSha(commit.revision)} isn't on origin yet`] };
  const shas: Record<string, string> = { [prd.name]: commit.origin };
  const facts: string[] = [];
  for (const entry of input.repositories) {
    const named = (fact: string) => input.repositories.length > 1 ? `${context.labelOf(entry.name)}: ${fact}` : fact;
    const dirty = await uncommittedFiles(git, expandHome(entry.worktreePath));
    if (dirty === undefined) facts.push(named("Kiln couldn't read whether anything is uncommitted"));
    else if (dirty.length > 0) facts.push(named(`${dirty.length} ${dirty.length === 1 ? "file" : "files"} changed, not committed`));
    if (entry === prd) continue;
    const checkout = expandHome(entry.mainCheckoutPath);
    const read = await readOriginWithRetry(context, { mainCheckoutPath: checkout, worktreePath: checkout });
    if (!read.ok) { facts.push(named(`Couldn't reach origin: ${read.error}`)); continue; }
    const tip = read.commit ?? await localBranchCommit(git, checkout, branch);
    if (tip === undefined || read.commit === undefined && tip !== entry.baseCommit) facts.push(named(`${branch} isn't on origin yet`));
    else shas[entry.name] = tip;
  }
  return facts.length > 0 ? { ok: false, facts } : { ok: true, shas };
}
