import { writtenDirectory } from "../requirements/run-path.js";
import { preparesPhase } from "./preparation-state.js";
/** Read-only proposal evaluation. Acceptance and setup remain owned by the continuation command. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseGithubOrigin } from "../github-origin.js";
import { writeDurableMetadata } from "../control/durable-file.js";
import { isAncestorOf } from "../plan/phase-ids.js";
import { dependencyIds, leavesOf } from "../plan/phase-plan.js";
import type { PrdRecord } from "../state/records.js";
import type { CompletionAccounting } from "./completed-plan-accounting.js";
import { gitRead, remoteBase, observeGitPlan } from "./completed-plan-sources.js";
import { runGit, originBranches, type GitContext } from "./git-reads.js";
import { PLAN_LIMIT, PlanCapacityError, phaseRepositories, completedPhaseScopeUnchanged, type PlanBaseline, type PlanSource } from "./plan-reconciliation.js";
import { extractPreparation, type PreparationInstruction } from "./preparation-documents.js";
const authorityDigest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
/**
 * The settings an offer to go on is bound to: its branch, bases and folders. The rest can change
 * while it is offered and are read when it is accepted (Kiln Follow Your Run UI AC-SETTINGS-01).
 */
export function continuationSettingsDigest({ featureBranch, baseBranch, bases, workspaceFolder, worktreePath }: PrdRecord["settings"]): string {
  return authorityDigest({ featureBranch, baseBranch, bases, workspaceFolder, worktreePath });
}
import { readPendingAuthority, pendingForProposal, type ContinuationInputObservation } from "./continuation-authority.js";
import { mergeTargetKey, type MergeTarget } from "../state/development-delivery.js";
import { findRepository, repositoriesParent } from "./repositories.js";
import { preparationReads, reachedName, reachRecordNames, recordedName, recordLabelSet, type PlanReach } from "./plan-repositories.js";
import { labelAmong, shortNameOf } from "./repository-labels.js";
import { defaultBaseBranch, expandHome } from "./worktree-setup.js";
import type { BranchSource } from "./finished-start-from.js";

export interface ReadinessPrerequisite { phaseId: string; status: "integrated_verified" | "preparation_available" | "blocked" | "unknown"; evidence: string[]; recovery?: string;
  /** A branch offer only: per repository whose base holds the phase, the commit there that proves it, which activation stamps. */
  integration?: Record<string, string> }
export interface PreparationBinding extends PreparationInstruction { sourceRevision: string; repositoryIdentity: string; baseBranch: string; baseRevision: string; authorization: "phase_preparation" | "delivery_target"; valid: boolean;
  /** Shown to the page only, never saved: the repository's label (find repositories anywhere AC-FOLDER-02). */
  label?: string }
/** The one copy of the plan an offer was read from (Kiln After Delivery AC-BACK-03): `branch` is one that holds later work (Kiln Pick Up Work Built by Hand AC-PICKUP-01). */
export interface ProposalSource { kind: "remote_base" | "main_checkout" | "branch"; branch: string; revision: string }
/** What a branch offer's page showed of each repository, kept so the press can tell what changed. Outside `scopeDigest`: none of it voids an early-merge grant. */
export interface BranchView {
  /** The one folder holding the branch's worktrees in several repositories. */
  workspaceFolder?: string;
  closedCount: number;
  repositories: { name: string; hasBranch: boolean; ref?: "local" | "origin"; worktreePath?: string; uncommittedCount?: number; pullRequest?: number; aheadOfOrigin?: number }[];
}
/** A commit the main checkout's base branch holds beyond the remote base, oldest first, and whether it touches only this PRD's documents (AC-BACK-05). */
export interface UnpushedCommit { sha: string; subject: string; onlyDocuments: boolean }
export interface ContinuationProposal {
  formatVersion: 1; id: string; completedExecutionId: string; baselineId: string; candidateDigest: string;
  source?: ProposalSource;
  /** For an offer read from the main checkout: the commits Continue's push session pushes (Kiln After Delivery "Continue and the Push Session"). */
  commits?: UnpushedCommit[];
  added: { id: string; title: string; file: string }[]; firstEligiblePhase?: string;
  readiness: "ready" | "blocked"; problems: string[]; prerequisites: ReadinessPrerequisite[];
  /** shortName: kept when it differs from name, so the accepted workspace's entries keep it (find repositories anywhere AC-FOLDER-01). */
  repositories: { name: string; shortName?: string; identity: string; path: string; baseBranch: string; baseRevision: string;
    /** A branch offer only: the branch's tip and merge base here, or the base revision for both where the repository lacks the branch. */
    startsAt?: { revision: string; mergeBase: string } }[];
  /** The repositories the phases name that Kiln would ask about or can't use, so the offer has no base for them; for the merge question alone, outside `scopeDigest`. */
  withoutBase?: { name: string; label: string }[];
  branchView?: BranchView;
  preparation: PreparationBinding[]; settingsDigest: string;
  /** Proposals saved before Kiln After Delivery: a digest of the main checkout's files, no longer read or written. */
  sharedDigest?: string;
  permissionDigest?: string; scopeDigest?: string; grantEligible?: boolean;
  /** Read evidence already covered by permissionDigest, retained for partial observations. */
  permissionInputs?: { repository: string; digest: string }[];
  authorization?: { revision: number; executionId?: string; superseded: boolean; targets: { target: MergeTarget; granted: boolean }[] };
}
export interface ReadinessInput {
  source?: ProposalSource;
  commits?: UnpushedCommit[];
  /**
   * The delivery reading (Kiln After Delivery "The Plan Check", step 4): `merged` maps a repository to
   * its delivery pull request's merge commit, `heads` to the commits it delivered, and `closed` lists
   * the pull requests closed without merging. The run's branch held every phase in its completion
   * record, so a confirmed merge proves them all in that repository.
   */
  delivery?: { merged: Record<string, string>; heads: Record<string, string[]>; closed: { repository: string; number: number }[] };
  /** The branch the candidate plan was read from, when Continue starts from one. */
  onBranch?: BranchSource;
  record: PrdRecord; baseline: PlanBaseline; candidate: PlanSource; accounting: Omit<CompletionAccounting, "id">;
  git: GitContext; shared: string; directory: string; problems: string[];
  observeInput?: (observation: ContinuationInputObservation) => void;
}
export async function evaluateContinuationReadiness(input: ReadinessInput): Promise<ContinuationProposal> {
  const { record, baseline, candidate, accounting, git, shared } = input;
  if (!record.executionId) throw new Error("baseline_unavailable: restore the completed execution identity before building an offer.");
  const problems = [...input.problems]; const repositories: ContinuationProposal["repositories"] = [];
  const added = accounting.leaves.filter(row => row.classification === "new_unfinished").map(({ id, title, file }) => ({ id, title, file }));
  const first = leavesOf(candidate.plan).find(phase => added.some(row => row.id === phase.id));
  const prerequisites: ReadinessPrerequisite[] = [];
  const { onBranch } = input;
  // A branch offer needs its workspaces for the audits and the pull request, with or without a phase left.
  const names = added.length || onBranch ? [...new Set([record.repository.name, ...candidate.plan.phases.flatMap(phase => phase.repositories)])] : [];
  // Each name reaches its repository first, and the reader works with Kiln's name for it (find repositories anywhere "Names").
  const reach = names.length ? await reachRecordNames(git, record, shared, candidate.plan.phases) : new Map<string, PlanReach>();
  const seen = new Set<string>();
  const withoutBase: { name: string; label: string }[] = [];
  // Each repository in a problem by its label (find repositories anywhere AC-FOLDER-02).
  const labels = recordLabelSet(record, candidate.plan.phases);
  const shown = (name: string): string => {
    const entry = record.repositories.find(one => one.name === name);
    const one = entry ? { shortName: shortNameOf(entry), addressPath: entry.github } : labels.find(member => member.name === name || member.shortName === name);
    return one ? labelAmong(one, labels) : name;
  };
  // A repository Kiln would ask about is left out: the stop before the phase that names it asks (find repositories anywhere AC-ASK-07), unless the first phase's preparation reads it.
  // So is it on a branch, unless a phase closed there names it: that phase's work must be found.
  const namedClosed = (written: string) => accounting.leaves.find(leaf => leaf.classification === "closed_on_branch" && candidate.plan.phases.some(phase => (phase.id === leaf.id || isAncestorOf(phase.id, leaf.id)) && phase.repositories.includes(written)))?.id;
  /** Names a repository the offer has no base for, once, for the merge question. */
  const leaveOut = (about: { name: string; label: string }) => { if (!withoutBase.some(one => one.name === about.name)) withoutBase.push(about); };
  const prepared = names.length ? preparationReads(candidate, writtenDirectory(record), first, record.repository.name) : new Set<string>();
  for (const written of names) {
    const reached = reachedName(written, record.repository.name, reach.get(written));
    const closedBy = "problem" in reached ? namedClosed(written) : undefined;
    if ("problem" in reached) { const row = reach.get(written); const about = row?.kind === "repository" ? { name: row.row.addressPath, label: labelAmong({ shortName: row.row.shortName, addressPath: row.row.addressPath }, labels) } : { name: written, label: written }; leaveOut(about); }
    if ("question" in reached && !prepared.has(written.toLowerCase()) && closedBy === undefined) continue;
    if ("problem" in reached) { if (reached.unavailable) throw new Error(`source_unavailable: ${reached.problem} Restore repository access, then check again.`); problems.push(closedBy === undefined ? reached.problem : `Phase ${closedBy}: ${reached.problem}`); continue; }
    const name = reached.name;
    if (seen.has(name)) continue;
    seen.add(name);
    let repo: { mainCheckoutPath: string; github: string; baseBranch: string; shortName?: string } | undefined = record.repositories.find(one => one.name === name);
    if (!repo) {
      const found = reached.row?.found ? { ok: true as const, repository: reached.row.found } : await findRepository(git, repositoriesParent(shared), name, first?.fileName ?? "current plan");
      if (!found.ok) { if (found.unavailable) throw new Error(`source_unavailable: ${found.problem} Restore repository access, then check again.`); problems.push(found.problem); leaveOut({ name, label: shown(name) }); continue; }
      const origin = await originBranches(git, found.repository.mainCheckoutPath);
      if (!origin.ok) throw new Error(`source_unavailable: Could not read ${shown(name)}'s delivery bases: ${origin.error}. Restore repository access, then check for new phases again.`);
      const baseBranch = record.settings.bases[name] ?? defaultBaseBranch(origin.value);
      if (!baseBranch) { leaveOut({ name: found.repository.github, label: shown(name) }); problems.push(`Establish a configured delivery base for ${shown(name)}, then check again.`); continue; }
      repo = { ...found.repository, baseBranch };
    }
    const path = name === record.repository.name ? shared : expandHome(repo.mainCheckoutPath);
    const origin = parseGithubOrigin(await gitRead(git, path, ["config", "--get", "remote.origin.url"]));
    input.observeInput?.({ kind: "repository", repository: name, identity: origin ? `${origin.owner}/${origin.name}` : null });
    if (!origin || `${origin.owner}/${origin.name}`.toLowerCase() !== repo.github.toLowerCase()) { problems.push(`Restore the recorded ${repo.github} origin for ${shown(name)}, then check again.`); continue; }
    const baseRevision = await remoteBase(git, path, repo.baseBranch, true, revision => input.observeInput?.({ kind: "base", repository: name, branch: repo.baseBranch, revision }));
    repositories.push({ name, ...(repo.shortName === undefined ? {} : { shortName: repo.shortName }), identity: repo.github, path, baseBranch: repo.baseBranch, baseRevision, ...(onBranch ? { startsAt: startOn(onBranch, name, baseRevision, problems, shown(name)) } : {}) });
  }
  const extracted = await bindPreparation({ git, record, candidate, first, repositories, problems, label: shown, ...(input.observeInput ? { observeInput: input.observeInput } : {}) });
  const preparation = extracted.preparation;
  for (const row of accounting.leaves) {
    if (row.classification === "new_unfinished") continue;
    const integrationProblems: string[] = [];
    if (row.classification === "closed_on_branch") {
      prerequisites.push({ phaseId: row.id, status: "integrated_verified", evidence: [`${onBranch!.branch}@${onBranch!.tip}`] }); continue;
    }
    const integration: Record<string, string> = {};
    if (row.classification === "carried_completed" && (added.length || onBranch)) {
      const receipt = baseline.completions[row.id];
      const affected = [...new Set([record.repository.name, ...(receipt?.scopeRepositories ?? phaseRepositories(baseline.active, row.id)).map(name => recordedName(record, name))])];
      for (const name of affected) {
        const repo = repositories.find(repo => repo.name === name);
        const revision = receipt?.repositories?.[name]?.revision ?? (name === record.repository.name ? receipt?.revision : undefined);
        const closed = input.delivery?.closed.find(pull => pull.repository === name);
        const mergeCommit = input.delivery?.merged[name];
        if (repo && onBranch) {
          const found = await proofOf(input, row.id, repo, name, revision);
          if (found.inBase) integration[name] = found.inBase;
          if (found.atStart) continue;
          await requireRetained(git, row.id, repo.path, mergeCommit ? undefined : revision, shown(name));
          const where = onBranch.preview.repositories.some(one => one.name === name && one.hasBranch) ? onBranch.branch : `origin/${repo.baseBranch}`;
          integrationProblems.push(closed ? `Pull request #${closed.number} in ${shown(name)} was closed without merging, and its work is not in ${where}. Bring that work in there, then check again.`
            : mergeCommit ? `Phase ${row.id}: the merge commit ${mergeCommit.slice(0, 7)} of ${shown(name)}'s pull request is not in ${where}.`
            : revision ? `Phase ${row.id}: ${shown(name)} completion ${revision} is not in ${where}. Bring that work in there, then check again.`
            : `Phase ${row.id}: restore the retained ${shown(name)} completion revision before checking integration.`);
          continue;
        }
        if (repo && (mergeCommit || revision) && (await proofOf(input, row.id, repo, name, revision)).atStart) continue;
        if (repo && mergeCommit) { integrationProblems.push(`Phase ${row.id}: the merge commit ${mergeCommit.slice(0, 7)} of ${shown(name)}'s pull request is not in origin/${repo.baseBranch}.`); continue; }
        if (!repo || !revision) { integrationProblems.push(`Phase ${row.id}: restore the retained ${shown(name)} completion revision before checking integration.`); continue; }
        await requireRetained(git, row.id, repo.path, revision, shown(name));
        if (closed) integrationProblems.push(`Pull request #${closed.number} in ${shown(name)} was closed without merging, so its work is not in ${repo.baseBranch}. Reopen it on GitHub and merge it, and Continue comes back.`);
        else integrationProblems.push(`Phase ${row.id}: ${shown(name)} completion ${revision} is not integrated in origin/${repo.baseBranch}; reconcile explicit preparation before continuing.`);
      }
    }
    if (row.classification === "externally_verified" || row.classification === "carried_completed" && !integrationProblems.length) {
      prerequisites.push({ phaseId: row.id, status: "integrated_verified", evidence: row.repositories.map(repo => `${repo.identity}@${repo.revision} in ${repo.baseRevision}`), ...(onBranch ? { integration } : {}) }); continue;
    }
    const bindings = preparation.filter(binding => preparesPhase(binding, row.id));
    const requiredNames = [...new Set([record.repository.name, ...(row.classification === "carried_completed" ? baseline.completions[row.id]?.scopeRepositories ?? phaseRepositories(baseline.active, row.id) : phaseRepositories(candidate, row.id)).map(name => recordedName(record, name))])];
    // Preparation cannot substitute for a missing retained provider receipt or changed old scope.
    const eligible = (row.classification === "externally_unverified" && row.provenance === "not_applicable" || row.classification === "carried_completed") && first && preparesPhase({ prerequisites: dependencyIds(first.dependenciesText) }, row.id) && requiredNames.every(name => bindings.some(binding => binding.repository === name && binding.valid));
    if (eligible && !extracted.extractedProblems.length) prerequisites.push({ phaseId: row.id, status: "preparation_available", evidence: bindings.map(binding => `${binding.repositoryIdentity}@${binding.sourceRevision}; authorization ${binding.authorization}`) });
    else { problems.push(...row.problems, ...integrationProblems); prerequisites.push({ phaseId: row.id, status: "blocked", evidence: [...row.problems, ...integrationProblems], recovery: "Restore the missing evidence or reconcile an explicit authorized preparation in the first unfinished phase, then check again." }); }
  }
  if (first) for (const id of dependencyIds(first.dependenciesText)) {
    const descendants = accounting.leaves.filter(row => row.id === id || isAncestorOf(id, row.id));
    if (!descendants.length || descendants.some(row => row.classification === "new_unfinished" || !prerequisites.some(value => value.phaseId === row.id && ["integrated_verified", "preparation_available"].includes(value.status)))) problems.push(`Phase ${first.id}: prerequisite ${id} is not ready. Reconcile its evidence/preparation before starting dependent implementation.`);
  }
  // A branch offer stands on the branch's tips, which the check compares once more; new commits on the base don't fail it.
  if (!onBranch) for (const repo of repositories) {
    const revision = await remoteBase(git, repo.path, repo.baseBranch, false);
    input.observeInput?.({ kind: "base", repository: repo.name, branch: repo.baseBranch, revision });
    if (revision !== repo.baseRevision) throw new Error(`source_changed: ${shown(repo.name)}/${repo.baseBranch} moved during readiness evaluation. Check again.`);
  }
  for (const binding of preparation) {
    const repo = repositories.find(one => one.name === binding.repository)!;
    const revision = (await gitRead(git, repo.path, ["rev-parse", "--verify", "--end-of-options", `${binding.sourceRef}^{commit}`])).trim();
    input.observeInput?.({ kind: "source", repository: repo.name, sourceRef: binding.sourceRef, revision });
    if (revision !== binding.sourceRevision) throw new Error(`source_changed: preparation source ${binding.sourceRef} moved. Check again.`);
  }
  const body: Omit<ContinuationProposal, "id"> = { formatVersion: 1, completedExecutionId: record.executionId, baselineId: baseline.id, candidateDigest: candidate.digest, ...(input.source ? { source: input.source } : {}), ...(input.commits ? { commits: input.commits } : {}), added, ...(first ? { firstEligiblePhase: first.id } : {}), readiness: problems.length ? "blocked" : "ready", problems: [...new Set(problems)], prerequisites, repositories, preparation, settingsDigest: continuationSettingsDigest(record.settings) };
  const scopeDigest = authorityDigest(body);
  const retained = readPendingAuthority(input.directory, record);
  const pending = pendingForProposal(retained, { scopeDigest, completedExecutionId: record.executionId });
  const targets = [...new Map(preparation.filter(binding => binding.authorization === "delivery_target" && binding.destination === binding.baseBranch).map(binding => {
    const target = { repository: `github.com/${binding.repositoryIdentity}`.toLowerCase(), baseBranch: binding.baseBranch };
    return [mergeTargetKey(target), target];
  })).values()].map(target => ({ target, granted: !!pending?.authorization.grants.some(grant => mergeTargetKey(grant.target) === mergeTargetKey(target)) }));
  const bound = { ...body, ...(withoutBase.length ? { withoutBase } : {}), ...(onBranch ? { branchView: viewOf(onBranch) } : {}), scopeDigest, grantEligible: !problems.length, authorization: { revision: pending?.authorization.revision ?? 0, ...(pending ? { executionId: pending.executionId } : {}), superseded: !!retained && !pending, targets } };
  for (const { target, granted } of targets) if (!granted) bound.problems.push(`${target.repository}/${target.baseBranch} needs an explicit early-merge target grant for the proposed fresh run. Earlier execution grants do not apply; existing CI/CD may run before the PRD finishes.`);
  bound.readiness = bound.problems.length ? "blocked" : "ready";
  return { ...bound, id: authorityDigest(bound) };
}

/** Where Continue on a branch starts in one repository: the branch's tip and merge base, or the base where it is cut new. */
function startOn(source: BranchSource, name: string, baseRevision: string, problems: string[], label: string): { revision: string; mergeBase: string } {
  const read = source.preview.repositories.find(one => one.name === name);
  if (read?.hasBranch && read.tip && read.mergeBase) return { revision: read.tip, mergeBase: read.mergeBase };
  // A branch the preview refused has its reason already; a repository it never read does not.
  if (!read) problems.push(`Kiln couldn’t read ${source.branch} in ${label}. Check for new phases again.`);
  return { revision: baseRevision, mergeBase: baseRevision };
}

function viewOf(source: BranchSource): BranchView {
  const { preview } = source;
  return { ...(preview.workspaceFolder ? { workspaceFolder: preview.workspaceFolder } : {}), closedCount: preview.closedCount,
    repositories: preview.repositories.map(one => ({ name: one.name, hasBranch: one.hasBranch, ...(one.tipFrom ? { ref: one.tipFrom } : {}), ...(one.worktree ? { worktreePath: one.worktree.path } : {}), ...(one.worktree?.uncommittedFiles ? { uncommittedCount: one.worktree.uncommittedFiles } : {}),
      ...(one.pullRequest && "number" in one.pullRequest ? { pullRequest: one.pullRequest.number } : {}), ...(one.aheadOfOrigin ? { aheadOfOrigin: one.aheadOfOrigin } : {}) })) };
}

/** A completion whose commit this machine no longer has proves nothing either way. */
async function requireRetained(git: GitContext, phaseId: string, path: string, revision: string | undefined, label: string): Promise<void> {
  if (revision && (await runGit(git, path, ["cat-file", "-e", `${revision}^{commit}`])).exitCode !== 0) throw new Error(`Could not check retained Phase ${phaseId} integration in ${label}. Restore revision ${revision}.`);
}

/**
 * What proves a completed phase is in one repository where the continued run starts (Kiln Pick Up
 * Work Built by Hand, "What proves a phase reached the base"): the confirmed merge commit, by any
 * merge method, a commit that merge delivered, the phase's own commit, the base an earlier
 * continuation verified it in, or an early merge. `inBase` is the one the base itself holds.
 */
async function proofOf(input: ReadinessInput, phaseId: string, repo: ContinuationProposal["repositories"][number], name: string, revision: string | undefined): Promise<{ atStart: boolean; inBase?: string }> {
  const { git, record } = input;
  const start = repo.startsAt?.revision ?? repo.baseRevision;
  const holds = (commit: string, at: string) => baseContains(git, repo.path, commit, at);
  const proofs: string[] = [];
  const merged = input.delivery?.merged[name];
  if (merged) proofs.push(merged);
  if (revision) proofs.push(revision);
  const retained = input.baseline.completions[phaseId]?.repositories?.[name];
  if (revision && retained?.identity.toLowerCase() === repo.identity.toLowerCase() && retained.integration?.sourceRevision === revision && /^[a-f0-9]{40,64}$/.test(retained.integration.baseRevision)) proofs.push(retained.integration.baseRevision);
  if (revision) for (const checkpoint of record.developmentDelivery?.checkpoints ?? []) {
    const merge = checkpoint.merge;
    if (!merge || checkpoint.mergeUnresolvedReason || checkpoint.supersededBy || checkpoint.target.repository !== `github.com/${repo.identity}`.toLowerCase() || checkpoint.target.baseBranch !== repo.baseBranch || merge.sourceHead !== checkpoint.headSha || merge.mergedHead !== merge.sourceHead) continue;
    if (await holds(revision, merge.sourceHead)) proofs.push(merge.resultSha);
  }
  // A delivered head stands for the merge only once GitHub confirmed it; it proves a start, and never what the base holds.
  const heads = merged ? input.delivery?.heads[name] ?? [] : [];
  let atStart = false;
  for (const commit of [...proofs, ...heads]) if (await holds(commit, start)) { atStart = true; break; }
  if (!repo.startsAt) return { atStart };
  for (const commit of proofs) if (await holds(commit, repo.baseRevision)) return { atStart, inBase: commit };
  return { atStart };
}

/**
 * The preparation binding (extraction, source and revision pinning, repository identity, base,
 * prerequisite scope, destination and check validation) for a plan's first leaf, shared by
 * continuation readiness and a base-branch start from the Folder missing page (missing worktree
 * recovery, "Start", From the base branch, step 3). Problems are appended to `input.problems`.
 */
/** Whether the base revision holds a commit; a commit missing from the object store is not in it. */
async function baseContains(git: GitContext, path: string, commit: string, base: string): Promise<boolean> {
  if ((await runGit(git, path, ["cat-file", "-e", `${commit}^{commit}`])).exitCode !== 0) return false;
  const result = await runGit(git, path, ["merge-base", "--is-ancestor", commit, base]);
  if (result.exitCode !== 0 && result.exitCode !== 1) throw new Error(`Could not tell whether ${commit} is in the base revision ${base}.`);
  return result.exitCode === 0;
}

export async function bindPreparation(input: { git: GitContext; record: PrdRecord; candidate: PlanSource; first: import("../plan/phase-plan.js").PlannedPhase | undefined; repositories: ContinuationProposal["repositories"]; problems: string[]; observeInput?: (observation: ContinuationInputObservation) => void; /** What a repository is shown by (find repositories anywhere AC-FOLDER-02). */ label?: (name: string) => string; /** What a name as a phase document writes it is shown by; `label` when absent. */ labelWritten?: (name: string) => string }): Promise<{ preparation: PreparationBinding[]; extractedProblems: string[] }> {
  const { git, record, candidate, first, repositories, problems } = input;
  const label = input.label ?? ((name: string) => name);
  const labelWritten = input.labelWritten ?? label;
  const preparation: PreparationBinding[] = [];
  const extracted = first ? extractPreparation(candidate, writtenDirectory(record), first, [...new Set([record.repository.name, ...candidate.plan.phases.filter(phase => phase.id === first.id || isAncestorOf(phase.id, first.id)).flatMap(phase => phase.repositories)])]) : { instructions: [], problems: [] };
  problems.push(...extracted.problems);
  for (const instruction of extracted.instructions) {
    const problemCount = problems.length;
    const repository = repositories.find(one => one.name === instruction.repository);
    if (!repository) { problems.push(`Preparation repository ${labelWritten(instruction.repository)} is unavailable.`); continue; }
    const resolved = await runGit(git, repository.path, ["rev-parse", "--verify", "--end-of-options", `${instruction.sourceRef}^{commit}`]);
    if (resolved.exitCode === 0) input.observeInput?.({ kind: "source", repository: repository.name, sourceRef: instruction.sourceRef, revision: resolved.stdout.trim() });
    const pinned = await runGit(git, repository.path, ["rev-parse", "--verify", "--end-of-options", `${instruction.revision}^{commit}`]);
    if (resolved.exitCode !== 0 || pinned.exitCode !== 0 || resolved.stdout.trim() !== pinned.stdout.trim()) { problems.push(`Phase ${instruction.phaseId}: restore source ${instruction.sourceRef} at ${instruction.revision} in ${label(repository.name)}; the branch and immutable revision must agree.`); continue; }
    const binding: PreparationBinding = { ...instruction, sourceRevision: pinned.stdout.trim(), repositoryIdentity: repository.identity, baseBranch: repository.baseBranch, baseRevision: repository.baseRevision, authorization: instruction.destination === "assigned_feature" ? "phase_preparation" : "delivery_target", valid: false };
    preparation.push(binding);
    if (repository.name === record.repository.name) {
    const sourcePlan = await observeGitPlan(git, repository.path, writtenDirectory(record), binding.sourceRevision);
    for (const prerequisite of instruction.prerequisites) {
      const descendants = leavesOf(candidate.plan).filter(phase => preparesPhase({ prerequisites: [prerequisite] }, phase.id));
      if (!descendants.length || descendants.some(phase => !phase.closed || !sourcePlan.plan.phases.some(original => original.id === phase.id && original.closed && !original.splitInto) || !completedPhaseScopeUnchanged(sourcePlan, candidate, phase.id))) problems.push(`Phase ${instruction.phaseId}: source ${binding.sourceRevision} does not contain the unchanged Closed scope for prerequisite ${prerequisite} and every applicable leaf. Restore the matching source before preparation.`);
    }
    }
    if (instruction.destination !== "assigned_feature") {
      if (instruction.destination !== repository.baseBranch) problems.push(`Phase ${instruction.phaseId}: unknown integration destination ${instruction.destination}; use this phase's branch or configured ${repository.baseBranch}.`);

    }
    for (const check of binding.checks) {
      const packagePath = check.directory === "." ? "package.json" : `${check.directory}/package.json`;
      if (check.argv[0] === "npm") {
        const result = await runGit(git, repository.path, ["show", `${binding.sourceRevision}:${packagePath}`]);
        try {
          const manifest = JSON.parse(result.stdout) as { scripts?: Record<string, string> };
          const script = check.argv[1] === "run" ? check.argv[2] : check.argv[1];
          if (result.exitCode !== 0 || !script || !manifest.scripts?.[script]) throw new Error("missing script");
        } catch { problems.push(`${check.span.file}:${check.span.line}: validation command ${check.command} does not name a script in the identified source's ${packagePath}.`); }
      } else {
        const documentation = await runGit(git, repository.path, ["show", `${binding.sourceRevision}:README.md`]);
        const tool = check.argv[0]!;
        if (tool.startsWith("./")) {
          const script = check.directory === "." ? tool.slice(2) : `${check.directory}/${tool.slice(2)}`;
          const entry = await runGit(git, repository.path, ["ls-tree", binding.sourceRevision, "--", script]);
          if (script.split("/").includes("..") || !entry.stdout.startsWith("100755 blob ")) problems.push(`${check.span.file}:${check.span.line}: validation script ${script} is missing, unsafe or not executable in the identified source.`);
        } else if (!/^python(?:3(?:\.\d+)?)?$/.test(tool) || check.argv[1] !== "-m" || documentation.exitCode !== 0 || !documentation.stdout.includes(check.command)) problems.push(`${check.span.file}:${check.span.line}: establish the documented project tool for ${check.command} in the source README before preparation.`);
      }
    }

    binding.valid = problems.length === problemCount;
  }
  return { preparation, extractedProblems: extracted.problems };
}

export function retainContinuationProposal(directory: string, proposal: ContinuationProposal): void {
  if (Buffer.byteLength(JSON.stringify(proposal, null, 2)) + 1 > PLAN_LIMIT) throw new PlanCapacityError(PLAN_LIMIT, "proposal bytes");
  const path = join(directory, "continuation-proposals", `${proposal.id}.json`);
  if (!existsSync(path)) writeDurableMetadata(path, proposal);
}
export function readContinuationProposal(directory: string, id: string): ContinuationProposal {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error("Invalid continuation proposal identity.");
  const path = join(directory, "continuation-proposals", `${id}.json`);
  if (statSync(path).size > PLAN_LIMIT) throw new PlanCapacityError(PLAN_LIMIT, "proposal bytes");
  const value = JSON.parse(readFileSync(path, "utf8")) as ContinuationProposal; const { id: stored, ...body } = value;
  if (value.formatVersion !== 1 || stored !== id || authorityDigest(body) !== id) throw new Error("Continuation proposal is damaged or requires a newer Kiln.");
  return value;
}
