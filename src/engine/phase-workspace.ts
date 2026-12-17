// A parallel phase's own workspace (Kiln Parallel Phases, "A Parallel Phase's Workspace"): a
// folder holding a worktree of each of the PRD's repositories on the phase's own branch, made
// before its first session, and removed once its work is in the feature branch on origin. Every
// write here is a fast-forward, a worktree add or remove, or an unforced branch delete.

import { existsSync, readdirSync, rmdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { CheckResult, ParallelWorkspace, PhaseFacts, RepositoryEntry } from "../state/records.js";
import { CHECK_NAMES, readOriginWithRetry, type OriginTipInput } from "./checks.js";
import { ensureObjects, gitError, isAncestor, listWorktrees, localBranchCommit, runGit, shortSha, type GitContext, type WorktreeEntry } from "./git-reads.js";
import { shortNameOf } from "./repository-labels.js";
import { comparable, displayPath, expandHome, isWithin, joinNames, realPathOfNearestAncestor, SETUP_TIMEOUT_MS } from "./worktree-setup.js";
import type { HelperResult } from "../platform/helper-process.js";

/** A lock another git process holds is waited for this long, tried every second (design, "Git locks"). */
const LOCK_RETRY_MS = 30_000;
const LOCK_INTERVAL_MS = 1_000;
/** A folder just emptied can stay busy for a moment, so its removal is tried this long (design, "Removal"). */
const FOLDER_RETRY_MS = 10_000;
const FILES_NAMED = 3;

export interface WorkspaceContext extends OriginTipInput {
  /** The label each repository's messages name it by (find repositories anywhere AC-FOLDER-02). */
  labelOf: (name: string) => string;
  lockRetryMs?: number;
  folderRetryMs?: number;
}

/**
 * Where a phase's workspace goes and what its branch is called: beside the PRD's workspace folder,
 * or, for one repository whose worktree isn't directly inside that folder, beside the worktree.
 *
 *   phaseWorkspaceNames("gift-cards", "2a", "/work/.worktrees/gift-cards", [entry])
 *   // { workspaceFolder: "/work/.worktrees/gift-cards-phase-2a", branch: "wt/gift-cards-phase-2a" }
 */
export function phaseWorkspaceNames(prdFolder: string, phaseId: string, prdWorkspaceFolder: string, repositories: readonly RepositoryEntry[]): { workspaceFolder: string; branch: string } {
  const name = `${prdFolder}-phase-${phaseId}`;
  const workspace = resolve(expandHome(prdWorkspaceFolder));
  const only = repositories.length === 1 ? resolve(expandHome(repositories[0]!.worktreePath)) : undefined;
  const beside = only !== undefined && comparable(dirname(only)) !== comparable(workspace) ? dirname(only) : dirname(workspace);
  return { workspaceFolder: join(beside, name), branch: `wt/${name}` };
}

/** The folder name a repository's worktree has in a workspace: its short name for the PRD's repository, else Kiln's name for it. */
const worktreeFolder = (entry: RepositoryEntry): string => entry.kind === "prd" ? shortNameOf(entry) : entry.name;
const own = (facts: PhaseFacts, entry: RepositoryEntry) => facts.repositories[entry.name]?.worktreePath === undefined ? undefined : facts.repositories[entry.name]!;
const main = (entry: RepositoryEntry) => expandHome(entry.mainCheckoutPath);
const prdWorktree = (entry: RepositoryEntry) => expandHome(entry.worktreePath);
const samePath = (a: string, b: string) => comparable(realPathOfNearestAncestor(resolve(a))) === comparable(realPathOfNearestAncestor(resolve(b)));
const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms));

const heldLock = (result: HelperResult): string | undefined => result.exitCode === 0 ? undefined : /Unable to create '(.+?\.lock)': File exists/.exec(result.stderr)?.[1];

/** Runs a git write again every second while another process holds the lock it needs; `lock` is the file still held at the end. */
async function runWithLockRetry(context: WorkspaceContext, cwd: string, args: string[]): Promise<{ result: HelperResult; lock?: string }> {
  // Git's own wording tells a held lock from a refusal, so it is asked for in English.
  const git: GitContext = { ...context.git, env: { ...context.git.env, LC_ALL: "C" } };
  const deadline = Date.now() + (context.lockRetryMs ?? LOCK_RETRY_MS);
  for (;;) {
    const result = await runGit(git, cwd, args, SETUP_TIMEOUT_MS);
    const lock = heldLock(result);
    if (lock === undefined) return { result };
    if (context.git.signal?.aborted || Date.now() + LOCK_INTERVAL_MS > deadline) return { result, lock };
    await wait(LOCK_INTERVAL_MS);
  }
}

/** What stops the whole run rather than one phase: origin out of reach, or a PRD's worktree Kiln can't bring current. */
export interface BranchProblem {
  check: CheckResult;
  /** Origin couldn't be read, which is no answer to waive. */
  unavailable?: true;
  /** Only a lock another process still holds was in the way. */
  lock?: true;
}

export type OriginTips = Record<string, string | undefined>;

const branchRow = (fact: string): CheckResult => ({ name: CHECK_NAMES.featureBranch, passed: false, facts: [fact] });

export const originProblem = (label: string, error: string): BranchProblem => ({ unavailable: true, check: { name: CHECK_NAMES.plan, passed: false, facts: [`Couldn't reach origin in ${label}: ${error}`] } });
export const divergedProblem = (label: string, branch: string, local: string, origin: string): BranchProblem => ({
  check: branchRow(`${label}: ${branch} is at ${shortSha(local)} in the PRD's worktree and at ${shortSha(origin)} on origin, and neither holds the other's work`),
});

/**
 * Brings the PRD's worktree current in each repository (design, "Made by Kiln" step 1): origin's
 * feature tip is read and, where the worktree is behind it, fast-forwarded to. A repository whose
 * branch isn't on origin, or whose worktree is ahead, is left as it is. `known` holds tips this
 * pass has already read.
 *
 *   await bringCurrent(context, repositories)  // { ok: true, origins: { product: "9c3e01b…" } }
 */
export async function bringCurrent(context: WorkspaceContext, repositories: readonly RepositoryEntry[], known: OriginTips = {}): Promise<{ ok: true; origins: OriginTips } | { ok: false; problem: BranchProblem }> {
  const origins: OriginTips = {};
  const reads = await Promise.all(repositories.map(async entry => entry.name in known
    ? { entry, read: { ok: true as const, commit: known[entry.name] } }
    : { entry, read: await readOriginWithRetry(context, { mainCheckoutPath: main(entry), worktreePath: main(entry) }) }));
  for (const { entry, read } of reads) {
    if (!read.ok) return { ok: false, problem: originProblem(context.labelOf(entry.name), read.error) };
    origins[entry.name] = read.commit;
  }
  for (const entry of repositories) {
    const origin = origins[entry.name];
    if (origin === undefined) continue;
    const problem = await fastForward(context, entry, origin);
    if (problem) return { ok: false, problem };
  }
  return { ok: true, origins };
}

async function fastForward(context: WorkspaceContext, entry: RepositoryEntry, origin: string): Promise<BranchProblem | undefined> {
  const { git, branch } = context;
  const label = context.labelOf(entry.name);
  const cwd = prdWorktree(entry);
  const on = await runGit(git, main(entry), ["-C", cwd, "symbolic-ref", "--quiet", "--short", "HEAD"]);
  if (on.exitCode !== 0 && on.exitCode !== 1) return { check: branchRow(`${label}: ${gitError(on)}`) };
  if (on.stdout.trim() !== branch) return { check: branchRow(`${label}: the PRD's worktree is on ${on.stdout.trim() || "a detached HEAD"}, not ${branch}`) };
  const local = await localBranchCommit(git, main(entry), branch);
  if (local === undefined) return { check: branchRow(`${label}: ${branch} has no commit in the PRD's worktree`) };
  if (local === origin) return undefined;
  const failed = await ensureObjects(git, main(entry), origin, SETUP_TIMEOUT_MS);
  if (failed) return originProblem(label, gitError(failed));
  if (await isAncestor(git, main(entry), origin, local)) return undefined;
  if (!await isAncestor(git, main(entry), local, origin)) return divergedProblem(label, branch, local, origin);
  const merged = await runWithLockRetry(context, cwd, ["merge", "--ff-only", origin]);
  if (merged.result.exitCode === 0) return undefined;
  if (merged.lock !== undefined) return { lock: true, check: branchRow(`${label}: ${branch} can't move from ${shortSha(local)} to ${shortSha(origin)} because another Git process still holds ${displayPath(merged.lock)}. If none is running, remove that file`) };
  const files = filesInTheWay(merged.result.stderr);
  const move = `${label}: ${branch} can't move from ${shortSha(local)} to ${shortSha(origin)} in the PRD's worktree`;
  if (files.length === 0) return { check: branchRow(`${move}: ${gitError(merged.result)}`) };
  const named = files.length > FILES_NAMED ? `${files.slice(0, FILES_NAMED).join(", ")} and ${files.length - FILES_NAMED} more` : joinNames(files);
  return { check: branchRow(`${move} because of files that aren't committed: ${named}. Commit or move them in the PRD's worktree, then Check again`) };
}

/** The files git names when a merge would overwrite them: one per tab-indented line. */
const filesInTheWay = (stderr: string): string[] => /would be overwritten by merge/.test(stderr) ? stderr.split(/\r?\n/).filter(line => line.startsWith("\t")).map(line => line.trim()) : [];

/** What stops one phase before any session: its workspace can't be made, or something at its name may hold work. */
export type WorkspaceOutcome = { ok: true } | { ok: false; facts: string[] };

const mayHoldWork = (places: string[]): WorkspaceOutcome => ({ ok: false, facts: [`${joinNames(places)} may hold work that hasn't merged back. Bring that work into the feature branch or remove ${places.length === 1 ? "it" : "them"}, then Check again`] });

export interface MakeWorkspaceInput {
  facts: PhaseFacts;
  phaseId: string;
  prdFolder: string;
  prdWorkspaceFolder: string;
  /** The PRD's set-up repositories, the PRD's repository first. */
  repositories: readonly RepositoryEntry[];
  /** Origin's feature tips, as {@link bringCurrent} just read them. */
  origins: OriginTips;
  /** Saves the record: the workspace is recorded before its first git write. */
  save: () => void;
}

/**
 * Makes a phase's workspace, or brings the one its facts list up to date (design, "Made by Kiln"
 * steps 2 and 3). The facts are saved first, so a setup that stops partway is finished from them.
 */
export async function makeWorkspace(context: WorkspaceContext, input: MakeWorkspaceInput): Promise<WorkspaceOutcome> {
  const { facts, repositories, save } = input;
  if (facts.parallel?.removalRefused && facts.parallel.startedAt === undefined) {
    const removed = await removePrepared(context, { facts, repositories, save });
    if (removed === "deferred") return { ok: false, facts: ["Another Git process still holds a lock Kiln needs to remove this phase's earlier workspace"] };
    if (removed === "refused") return { ok: false, facts: [`Kiln couldn't remove this phase's earlier workspace: ${refusalText(context, facts.parallel)}`, ...workspacePlaces(context, facts, repositories)] };
  }
  const listed = facts.parallel !== undefined && facts.parallel.removedAt === undefined;
  if (!listed) {
    const names = phaseWorkspaceNames(input.prdFolder, input.phaseId, input.prdWorkspaceFolder, repositories);
    const cleared = await clearLeftover(context, names, repositories, input.origins);
    if (!cleared.ok) return cleared;
    facts.parallel = names;
    facts.repositories = {};
  }
  for (const entry of repositories) {
    if (own(facts, entry)) continue;
    const added = await recordOwnWorktree(context, facts, entry);
    if (!added.ok) return added;
  }
  save();
  for (const entry of repositories) {
    const made = await completeWorktree(context, facts, entry);
    if (!made.ok) return made;
    const current = await bringUnusedForward(context, facts, entry);
    if (!current.ok) return current;
  }
  save();
  return { ok: true };
}

/** Records where the phase's worktree of a repository goes and the feature tip its branch starts from. The caller saves. */
export async function recordOwnWorktree(context: WorkspaceContext, facts: PhaseFacts, entry: RepositoryEntry): Promise<WorkspaceOutcome> {
  const startCommit = await localBranchCommit(context.git, main(entry), context.branch);
  if (startCommit === undefined) return { ok: false, facts: [`${context.labelOf(entry.name)} has no ${context.branch} to start this phase from`] };
  facts.repositories[entry.name] = { startCommit, worktreePath: join(facts.parallel!.workspaceFolder, worktreeFolder(entry)) };
  return { ok: true };
}

/** Gives a phase its own worktree of one more repository, for `kiln add-repository` (AC-TREE-04). */
export async function addToWorkspace(context: WorkspaceContext, facts: PhaseFacts, entry: RepositoryEntry, save: () => void): Promise<WorkspaceOutcome> {
  if (!own(facts, entry)) {
    const recorded = await recordOwnWorktree(context, facts, entry);
    if (!recorded.ok) return recorded;
    save();
  }
  return completeWorktree(context, facts, entry);
}

/** The phase's worktree of a repository, made or finished from the record (design, "Made by Kiln" step 3). */
async function completeWorktree(context: WorkspaceContext, facts: PhaseFacts, entry: RepositoryEntry): Promise<WorkspaceOutcome> {
  const { git } = context;
  const { branch } = facts.parallel!;
  const { worktreePath, startCommit } = own(facts, entry)! as { worktreePath: string; startCommit: string };
  const label = context.labelOf(entry.name);
  const worktrees = await listWorktrees(git, main(entry));
  if (!worktrees.ok) return { ok: false, facts: [`Couldn't list ${label}'s worktrees: ${worktrees.error}`] };
  const at = worktrees.worktrees.find(one => samePath(one.path, worktreePath));
  if (at?.locked === "initializing") return mayHoldWork([`${displayPath(worktreePath)}, which Git left half made,`]);
  if (at && at.branch === branch && existsSync(worktreePath)) return { ok: true };
  if (at && at.branch !== branch && existsSync(worktreePath)) return mayHoldWork([displayPath(worktreePath)]);
  const elsewhere = worktrees.worktrees.find(one => one.branch === branch && one !== at);
  if (elsewhere) return mayHoldWork([`${branch} in ${label}, checked out at ${displayPath(elsewhere.path)},`]);
  const tip = await localBranchCommit(git, main(entry), branch);
  // Before its first session a branch is Kiln's own only while it is still where Kiln cut it.
  if (tip !== undefined && tip !== startCommit && facts.parallel!.startedAt === undefined) return mayHoldWork([`${branch} in ${label}`]);
  if (at) {
    // Git still lists a worktree whose folder is gone, and refuses to add one there until it is dropped.
    const dropped = await runGit(git, main(entry), ["worktree", "remove", worktreePath], SETUP_TIMEOUT_MS);
    if (dropped.exitCode !== 0) return { ok: false, facts: [`${label}: ${gitError(dropped)}`] };
  }
  const made = await runGit(git, main(entry), tip === undefined ? ["worktree", "add", "--no-track", "-b", branch, worktreePath, startCommit] : ["worktree", "add", worktreePath, branch], SETUP_TIMEOUT_MS);
  return made.exitCode === 0 ? { ok: true } : { ok: false, facts: [`Couldn't make this phase's worktree of ${label}: ${gitError(made)}`] };
}

/** A branch no session has used, still where it was cut, moves up to the feature branch, so the phase starts with every merged phase's work. */
async function bringUnusedForward(context: WorkspaceContext, facts: PhaseFacts, entry: RepositoryEntry): Promise<WorkspaceOutcome> {
  if (facts.parallel!.startedAt !== undefined) return { ok: true };
  const repository = own(facts, entry)!;
  const [tip, feature] = [await localBranchCommit(context.git, main(entry), facts.parallel!.branch), await localBranchCommit(context.git, main(entry), context.branch)];
  if (feature === undefined || tip !== repository.startCommit || feature === tip) return { ok: true };
  const moved = await runWithLockRetry(context, repository.worktreePath!, ["merge", "--ff-only", feature]);
  if (moved.result.exitCode !== 0) return { ok: false, facts: [`${context.labelOf(entry.name)}: ${facts.parallel!.branch} can't move up to ${context.branch}: ${gitError(moved.result)}`, ...workspacePlaces(context, facts, [entry])] };
  repository.startCommit = feature;
  return { ok: true };
}

const workspacePlaces = (context: WorkspaceContext, facts: PhaseFacts, repositories: readonly RepositoryEntry[]): string[] => {
  const { workspaceFolder, branch } = facts.parallel!;
  const outcome = mayHoldWork([displayPath(workspaceFolder), `${branch} in ${joinNames(repositories.map(entry => context.labelOf(entry.name)))}`]);
  return outcome.ok ? [] : outcome.facts;
};

/**
 * Something at the phase's name that its facts don't list (design, "Made by Kiln" step 3): cleared
 * only when every worktree in the folder is one of the PRD's on the phase's branch, each branch's
 * work is in origin's feature branch, and git removes them all unforced, leaving the folder empty.
 */
async function clearLeftover(context: WorkspaceContext, names: { workspaceFolder: string; branch: string }, repositories: readonly RepositoryEntry[], origins: OriginTips): Promise<WorkspaceOutcome> {
  const { git } = context;
  const folderThere = existsSync(names.workspaceFolder);
  const found: { entry: RepositoryEntry; tip: string | undefined; worktree: WorktreeEntry | undefined }[] = [];
  const places: string[] = folderThere ? [displayPath(names.workspaceFolder)] : [];
  let clearable = true;
  const inside: WorktreeEntry[] = [];
  const folder = comparable(realPathOfNearestAncestor(names.workspaceFolder));
  for (const entry of repositories) {
    const worktrees = await listWorktrees(git, main(entry));
    if (!worktrees.ok) return { ok: false, facts: [`Couldn't list ${context.labelOf(entry.name)}'s worktrees: ${worktrees.error}`] };
    const within = worktrees.worktrees.filter(one => isWithin(comparable(realPathOfNearestAncestor(resolve(one.path))), folder));
    inside.push(...within);
    if (within.some(one => one.branch !== names.branch || one.locked !== undefined)) clearable = false;
    const worktree = worktrees.worktrees.find(one => one.branch === names.branch);
    const tip = await localBranchCommit(git, main(entry), names.branch);
    if (tip === undefined && worktree === undefined) continue;
    places.push(`${names.branch} in ${context.labelOf(entry.name)}`);
    found.push({ entry, tip, worktree });
    if (worktree && !within.includes(worktree)) clearable = false;
    const origin = origins[entry.name];
    if (origin === undefined || tip !== undefined && !await isAncestor(git, main(entry), tip, origin)) clearable = false;
  }
  if (places.length === 0) return { ok: true };
  if (folderThere) {
    const held = (name: string) => inside.some(one => samePath(one.path, join(names.workspaceFolder, name)));
    if (!readFolder(names.workspaceFolder).every(held)) clearable = false;
  }
  if (!clearable) return mayHoldWork(places);
  for (const { entry, worktree } of found) {
    if (worktree && (await runGit(git, main(entry), ["worktree", "remove", worktree.path], SETUP_TIMEOUT_MS)).exitCode !== 0) return mayHoldWork(places);
  }
  for (const { entry, tip } of found) {
    if (tip !== undefined && (await runWithLockRetry(context, prdWorktree(entry), ["branch", "-d", names.branch])).result.exitCode !== 0) return mayHoldWork(places);
  }
  return await removeEmptyFolder(context, names.workspaceFolder) === undefined ? { ok: true } : mayHoldWork([displayPath(names.workspaceFolder)]);
}

const readFolder = (folder: string): string[] => { try { return readdirSync(folder); } catch { return []; } };

/** Removes the folder once nothing is in it; what is still there after the retries is why it couldn't. */
async function removeEmptyFolder(context: WorkspaceContext, folder: string): Promise<string | undefined> {
  const deadline = Date.now() + (context.folderRetryMs ?? FOLDER_RETRY_MS);
  for (;;) {
    if (!existsSync(folder)) return undefined;
    let reason: string;
    const left = readFolder(folder);
    if (left.length > 0) return `${displayPath(folder)} still holds ${joinNames(left.length > FILES_NAMED ? [...left.slice(0, FILES_NAMED), `${left.length - FILES_NAMED} more`] : left)}`;
    try { rmdirSync(folder); return undefined; } catch (error) { reason = (error as Error).message; }
    if (Date.now() + LOCK_INTERVAL_MS > deadline) return reason;
    await wait(LOCK_INTERVAL_MS);
  }
}

export interface RemoveWorkspaceInput {
  facts: PhaseFacts;
  repositories: readonly RepositoryEntry[];
  save: () => void;
  now?: () => Date;
}

export type RemovalOutcome = "removed" | "refused" | "deferred";

/**
 * Removes a done parallel phase's workspace and branches (AC-TREE-02), once {@link bringCurrent}
 * has read origin and brought the PRD's worktree up to it. Each branch's work is confirmed in
 * origin's feature branch again before anything goes. A refusal is recorded on the phase; a lock
 * another process holds records nothing, and the next pass tries again.
 */
export async function removeWorkspace(context: WorkspaceContext, input: RemoveWorkspaceInput & { origins: OriginTips }): Promise<RemovalOutcome> {
  const { facts } = input;
  const outcome = await takeDown(context, input, async (entry, tip) => {
    if (tip === own(facts, entry)!.startCommit) return undefined;
    const origin = input.origins[entry.name];
    return origin !== undefined && await isAncestor(context.git, main(entry), tip, origin) ? undefined : `${facts.parallel!.branch} holds commits that aren't in ${context.branch} on origin`;
  });
  if (outcome === "removed") { facts.parallel!.removedAt = (input.now?.() ?? new Date()).toISOString(); delete facts.parallel!.removalRefused; input.save(); }
  return outcome;
}

/** Removes a workspace no session ran in, its branches still where Kiln cut them; its entry goes with it. */
export async function removePrepared(context: WorkspaceContext, input: RemoveWorkspaceInput): Promise<RemovalOutcome> {
  const { facts } = input;
  const outcome = await takeDown(context, input, async (entry, tip) => tip === own(facts, entry)!.startCommit ? undefined : `${facts.parallel!.branch} is no longer where Kiln made it`);
  if (outcome === "removed") {
    delete facts.parallel;
    facts.repositories = Object.fromEntries(Object.entries(facts.repositories).filter(([, repository]) => repository.worktreePath === undefined));
    input.save();
  }
  return outcome;
}

async function takeDown(context: WorkspaceContext, input: RemoveWorkspaceInput, refusal: (entry: RepositoryEntry, tip: string) => Promise<string | undefined>): Promise<RemovalOutcome> {
  const { git } = context;
  const { facts } = input;
  const { branch, workspaceFolder } = facts.parallel!;
  const refuse = (message: string, repository?: string): RemovalOutcome => {
    facts.parallel!.removalRefused = { at: (input.now?.() ?? new Date()).toISOString(), ...(repository === undefined ? {} : { repository }), message };
    input.save();
    return "refused";
  };
  const mine = input.repositories.filter(entry => own(facts, entry));
  // Every branch is confirmed before the first worktree goes, so a refusal leaves the workspace whole.
  for (const entry of mine) {
    const tip = await localBranchCommit(git, main(entry), branch);
    const reason = tip === undefined ? undefined : await refusal(entry, tip);
    if (reason !== undefined) return refuse(reason, entry.name);
  }
  for (const entry of mine) {
    const { worktreePath } = own(facts, entry)!;
    const worktrees = await listWorktrees(git, main(entry));
    if (!worktrees.ok) return refuse(worktrees.error, entry.name);
    const at = worktrees.worktrees.find(one => samePath(one.path, worktreePath!));
    if (!at) continue;
    if (at.branch !== branch) return refuse(`${displayPath(worktreePath!)} is on ${at.branch ?? "a detached HEAD"}, not ${branch}`, entry.name);
    const removed = await runGit(git, main(entry), ["worktree", "remove", worktreePath!], SETUP_TIMEOUT_MS);
    if (removed.exitCode !== 0) return refuse(gitError(removed), entry.name);
  }
  for (const entry of mine) {
    if (await localBranchCommit(git, main(entry), branch) === undefined) continue;
    const deleted = await runWithLockRetry(context, prdWorktree(entry), ["branch", "-d", branch]);
    if (deleted.lock !== undefined) return "deferred";
    if (deleted.result.exitCode !== 0) return refuse(gitError(deleted.result), entry.name);
  }
  const left = await removeEmptyFolder(context, workspaceFolder);
  return left === undefined ? "removed" : refuse(left);
}

/** "returns-api: 'wt/gift-cards-phase-2' is not fully merged", as a phase's row says it. */
export function refusalText(context: Pick<WorkspaceContext, "labelOf">, parallel: ParallelWorkspace): string {
  const refused = parallel.removalRefused!;
  return refused.repository === undefined ? refused.message : `${context.labelOf(refused.repository)}: ${refused.message}`;
}

export interface WorkspaceState {
  /** Repositories whose branch is gone, by name: Kiln can't tell whether their work merged back. */
  branchGone: string[];
  /** Repositories whose worktree is gone while the branch remains. */
  worktreeGone: string[];
}

/** What is left of a parallel phase's workspace, for its Needs you page and before a resume. */
export async function readWorkspaceState(git: GitContext, facts: PhaseFacts, repositories: readonly RepositoryEntry[]): Promise<WorkspaceState> {
  const state: WorkspaceState = { branchGone: [], worktreeGone: [] };
  for (const entry of repositories) {
    const repository = own(facts, entry);
    if (!repository) continue;
    if (await localBranchCommit(git, main(entry), facts.parallel!.branch) === undefined) state.branchGone.push(entry.name);
    else if (!existsSync(repository.worktreePath!)) state.worktreeGone.push(entry.name);
  }
  return state;
}

/**
 * Before a resume (design, "Removal"): a worktree that has gone is made again from its branch, and
 * one whose branch has gone too is made again, with the branch, from the feature branch.
 */
export async function restoreWorkspace(context: WorkspaceContext, facts: PhaseFacts, repositories: readonly RepositoryEntry[], save: () => void): Promise<WorkspaceOutcome> {
  const state = await readWorkspaceState(context.git, facts, repositories);
  for (const name of [...state.branchGone, ...state.worktreeGone]) {
    const entry = repositories.find(one => one.name === name)!;
    if (state.branchGone.includes(name)) {
      const recorded = await recordOwnWorktree(context, facts, entry);
      if (!recorded.ok) return recorded;
      save();
    }
    const made = await completeWorktree(context, facts, entry);
    if (!made.ok) return made;
  }
  return { ok: true };
}

/** Whether a folder is inside this workspace: how a helper command run in it finds its phase. */
export const isInWorkspace = (folder: string, parallel: ParallelWorkspace): boolean => isWithin(comparable(realPathOfNearestAncestor(resolve(folder))), comparable(realPathOfNearestAncestor(resolve(parallel.workspaceFolder))));
