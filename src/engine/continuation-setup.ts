import { writtenDirectory } from "../requirements/run-path.js";
import { continuedModelChoices } from "../models/keep.js";
/** Fresh execution intentions and strict reconciliation of owned, still-unused worktrees. */
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { PrdRecord } from "../state/records.js";
import type { Receipt } from "../control/commands.js";
import { gitRead } from "./completed-plan-sources.js";
import { listWorktrees, type GitContext } from "./git-reads.js";
import type { ContinuationProposal } from "./continuation-readiness.js";
import { readPendingAuthority, pendingForProposal } from "./continuation-authority.js";
import { retainExecution, sourceBranch, type ContinuationAcceptance } from "./continuation-state.js";
import { setUpExistingBranch } from "./existing-branch-setup.js";
import { checkFolder } from "./folder-check.js";
import { uncommittedFiles, uncommittedPrdProblem } from "./start-from.js";
import { addEntryWorktree, checkWorkspaceFolder, checkWorkspaceFolderPlacement, checkWorktreePath, comparable, displayPath, expandHome, realPathOfNearestAncestor } from "./worktree-setup.js";

export function newAcceptance(record: PrdRecord, directory: string, proposal: ContinuationProposal, candidateId: string, receipt: Receipt, at: string, press: Pick<ContinuationAcceptance, "pressedProposalId" | "startedFrom" | "countedByHand"> = {}): ContinuationAcceptance {
  const pending = pendingForProposal(readPendingAuthority(directory, record), proposal);
  const uuid = pending?.executionId ?? randomUUID();
  const folder = writtenDirectory(record).split("/").at(-1)!;
  // A branch is worked on where it is: its own name, its worktrees, and the one folder that holds them.
  const onBranch = sourceBranch(proposal);
  const view = onBranch === undefined ? undefined : proposal.branchView;
  const workspaceFolder = realPathOfNearestAncestor(view?.workspaceFolder ?? join(dirname(expandHome(record.settings.workspaceFolder)), `${folder}-continue-${uuid}`));
  const featureBranch = onBranch ?? `feature/${folder}-continue-${uuid}`;
  // A kept choice equal to Kiln's current default is dropped, so added phases take their tiers (Kiln Phase Model Tiers AC-KEEP-02, KEEP-003).
  const settings = { ...structuredClone(record.settings), modelChoices: continuedModelChoices(record.settings.modelChoices), workspaceFolder, featureBranch, developmentDeployments: { enabled: false, targets: [] } };
  const repositories = proposal.repositories.map(repo => {
    const seen = view?.repositories.find(one => one.name === repo.name);
    const start = seen?.hasBranch && repo.startsAt ? { baseCommit: repo.startsAt.mergeBase, runStartCommit: repo.startsAt.revision, ...(seen.worktreePath ? { adoptedWorktree: true as const } : {}) } : { baseCommit: repo.baseRevision };
    return { name: repo.name, ...(repo.shortName === undefined ? {} : { shortName: repo.shortName }), kind: repo.name === record.repository.name ? "prd" as const : "named" as const, mainCheckoutPath: repo.path, github: repo.identity, baseBranch: repo.baseBranch, ...start, worktreePath: seen?.worktreePath ?? join(workspaceFolder, repo.name) };
  });
  settings.worktreePath = repositories.find(repo => repo.kind === "prd")!.worktreePath;
  settings.bases = Object.fromEntries(repositories.filter(repo => repo.kind !== "prd").map(repo => [repo.name, repo.baseBranch]));
  settings.baseBranch = repositories.find(repo => repo.kind === "prd")!.baseBranch;
  return { formatVersion: 4, id: receipt.id, operationId: receipt.id, commandId: receipt.command_id, proposalId: proposal.id, completedExecutionId: record.executionId!, newExecutionId: uuid, ...(pending ? { pendingAuthorityId: pending.id, authorization: structuredClone(pending.authorization) } : {}), acceptedAt: at, candidateId, archiveId: retainExecution(directory, record), proposal, settings, repositories, canonicalWorkspace: realPathOfNearestAncestor(workspaceFolder), state: "preparing", ...press };
}
/** Whether a repository's recorded workspace is there and is what the acceptance says; one that is there and isn't throws. `directory` is the PRD's, from the repository's root. */
export async function validatePreparedWorkspace(git: GitContext, acceptance: ContinuationAcceptance, name: string, directory: string): Promise<boolean> {
  const entry = acceptance.repositories.find(repo => repo.name === name)!;
  const workspace = expandHome(acceptance.settings.workspaceFolder);
  if (comparable(realPathOfNearestAncestor(workspace)) !== comparable(acceptance.canonicalWorkspace) || existsSync(workspace) && lstatSync(workspace).isSymbolicLink()) throw new Error(`Workspace path changed: ${workspace}. Restore its original safe location before retrying.`);
  const worktrees = await listWorktrees(git, entry.mainCheckoutPath);
  if (!worktrees.ok) throw new Error(worktrees.error);
  const expected = comparable(resolve(entry.worktreePath));
  const there = worktrees.worktrees.find(tree => comparable(tree.path) === expected);
  if (!there) return false;
  // A branch that was already there keeps its uncommitted files, as Run Restart's Start leaves them, the PRD's own excepted.
  if (entry.runStartCommit !== undefined) {
    if (there.locked === "initializing" || there.branch !== acceptance.settings.featureBranch || (await checkFolder(git, entry)).state !== "in_place") throw new Error(`${displayPath(entry.worktreePath)} isn’t a complete worktree on ${acceptance.settings.featureBranch}. Nothing was changed there; check that branch out in it, then Retry preparation.`);
    const tip = (await gitRead(git, entry.worktreePath, ["rev-parse", "HEAD"])).trim();
    if (tip !== entry.runStartCommit) throw new Error(`${acceptance.settings.featureBranch} moved in ${displayPath(entry.worktreePath)}. Nothing was reset or overwritten; check for new phases to continue from where it is now.`);
    if (entry.kind === "prd") {
      const files = await uncommittedFiles(git, entry.worktreePath);
      if (files === undefined) throw new Error(`Kiln couldn’t read the uncommitted files in ${displayPath(entry.worktreePath)}. Retry preparation once Git can read that folder.`);
      const prdFiles = files.filter(file => file === directory || file.startsWith(`${directory}/`));
      if (prdFiles.length) throw new Error(uncommittedPrdProblem(entry.worktreePath, prdFiles));
    }
    return true;
  }
  if (there.locked === "initializing" || there.branch !== acceptance.settings.featureBranch || lstatSync(entry.worktreePath).isSymbolicLink() || comparable(realPathOfNearestAncestor(entry.worktreePath)) !== expected) throw new Error(`Occupied or incomplete workspace ${entry.worktreePath}. Preserve its work and reconcile the exact recorded branch before retrying.`);
  const head = (await gitRead(git, entry.worktreePath, ["rev-parse", "HEAD"])).trim();
  const status = await gitRead(git, entry.worktreePath, ["status", "--porcelain=v1", "--untracked-files=all", "--ignored"]);
  if (head !== entry.baseCommit || status.trim()) throw new Error(`User work or a moved branch is present in ${entry.worktreePath}. Nothing was reset or overwritten; reconcile it before retrying preparation.`);
  return true;
}
export async function prepareWorkspaces(git: GitContext, acceptance: ContinuationAcceptance, save: () => void, now: () => string, directory: string, label: (name: string) => string = (name) => name): Promise<void> {
  // Messages name each repository by its label (find repositories anywhere AC-FOLDER-02).
  const labelled = acceptance.repositories.map(repo => ({ name: repo.name, mainCheckoutPath: repo.mainCheckoutPath, label: label(repo.name) }));
  // Beside worktrees the branch already has, only each missing repository's own path is checked; the folder they are in stays as it is.
  const adopted = acceptance.repositories.some(repo => repo.adoptedWorktree);
  const placement = adopted ? undefined : await checkWorkspaceFolderPlacement(git, labelled, acceptance.settings.workspaceFolder);
  if (placement) throw new Error(placement);
  if (!adopted && !acceptance.repositories.some(repo => repo.setupCompletedAt)) {
    const existingOwned = await Promise.all(acceptance.repositories.map(repo => validatePreparedWorkspace(git, acceptance, repo.name, directory)));
    if (!existingOwned.some(Boolean)) {
      const error = await checkWorkspaceFolder(git, labelled, acceptance.settings.workspaceFolder);
      if (error) throw new Error(error);
    }
  }
  for (const entry of acceptance.repositories) {
    if (!await validatePreparedWorkspace(git, acceptance, entry.name, directory)) {
      const error = entry.adoptedWorktree ? undefined : await checkWorktreePath(git, entry.mainCheckoutPath, entry.worktreePath);
      if (error) throw new Error(error);
      const outcome = entry.runStartCommit !== undefined
        ? await setUpExistingBranch(git, entry, acceptance.settings.featureBranch, label(entry.name), { again: "then Retry preparation.", refresh: "Check for new phases to see it as it stands." })
        : await addEntryWorktree(git, entry, acceptance.settings.featureBranch, "then Retry preparation.", true, label(entry.name));
      if (!outcome.ok) throw new Error(outcome.error);
      if (!await validatePreparedWorkspace(git, acceptance, entry.name, directory)) throw new Error(`Setup could not establish the recorded workspace ${entry.worktreePath}.`);
    }
    entry.setupCompletedAt ??= now();
    save();
  }
}
