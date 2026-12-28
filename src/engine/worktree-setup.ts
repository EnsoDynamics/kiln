// The feature branch and its worktree in each of the PRD's repositories: the defaults, the
// field checks before Start, and the setup at Start, the only Git state Kiln ever changes (PRD
// AC-START-07, AC-GIT-01, AC-GIT-02; technical design, "Worktree and Branch Setup"; multi-repo
// AC-SPACE-01, technical design "The Workspace").

import { existsSync, lstatSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { defaultWorkspaceFolder, type CreatedBranch, type RepositoryEntry, type RepositoryKind, type Settings } from "../state/records.js";
import { defaultLoopSettings } from "../state/audit-loops.js";
import { ownBranchTip, readLocalBranch } from "./made-branch.js";
import { gitError, listWorktrees, localBranchCommit, originBranches, runGit, type GitContext, type OriginBranches, type WorktreeEntry } from "./git-reads.js";

/** Thirty minutes: the base check's fetch and `git worktree add`, which can download a lot (technical design, "Dependencies"). */
export const SETUP_TIMEOUT_MS = 30 * 60 * 1000;

export interface RepositoryPaths {
  mainCheckoutPath: string;
  /** Explicit Git-resolved CLI source; never an arbitrary branch search. */
  suppliedCheckoutPath?: string;
  repositoryName: string;
  folderName: string;
  /** `docs/prds/<name>`, with `/` separators. */
  prdDirectoryFromRoot: string;
}

/**
 * The settings a PRD starts with (AC-START-07, UI-004): branch `feature/<folder>`, worktree
 * `.worktrees/<folder>/<repository>` in the folder that holds the repository, as the Enso Method
 * places its worktrees, base `develop` when origin has it,
 * otherwise origin's default branch, no model choices of its own, so each phase takes its tier's
 * from Model defaults (Kiln Phase Model Tiers AC-PICK-01), and the default audit loop settings (AC-LOOP-01).
 */
export function defaultSettings(paths: RepositoryPaths, origin: OriginBranches | undefined): Settings {
  const base = origin === undefined ? "" : defaultBaseBranch(origin);
  return {
    workspaceFolder: defaultWorkspaceFolder(paths.mainCheckoutPath, paths.prdDirectoryFromRoot),
    worktreePath: join(dirname(paths.mainCheckoutPath), ".worktrees", paths.folderName, paths.repositoryName),
    featureBranch: `feature/${paths.folderName}`,
    baseBranch: base,
    bases: {},
    modelChoices: { phases: {} },
    keepAwake: true,
    resumeAfterUsageLimit: true,
    auditLoops: defaultLoopSettings(),
  };
}

/** The base a PRD starts from: `develop` when origin has it, otherwise origin's default branch, else none. */
export function defaultBaseBranch(origin: OriginBranches): string {
  return origin.branches.has("develop") ? "develop" : (origin.defaultBranch ?? "");
}

/** The base field's list: `develop`, then origin's default branch, then the rest by name. */
export function baseBranchChoices(origin: OriginBranches): string[] {
  const names = [...origin.branches.keys()].sort();
  const first = ["develop", origin.defaultBranch].filter((name, index, list): name is string => name !== undefined && origin.branches.has(name) && list.indexOf(name) === index);
  return [...first, ...names.filter((name) => !first.includes(name))];
}

/** Expands a leading `~` to the home directory. */
export function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/") || path.startsWith("~\\")) return join(homedir(), path.slice(2));
  return path;
}

export type FieldErrors = Partial<Record<"workspaceFolder" | "worktreePath" | "featureBranch" | "baseBranch" | "model" | "deliveryLimit" | "testLimit", string>>;

/** One of the PRD's repositories as the field checks and setup see it, the PRD's repository first. */
export interface PlannedRepository {
  name: string;
  /** Its short name, when `name` is the whole-path form (find repositories anywhere AC-FOLDER-01). */
  shortName?: string;
  kind: RepositoryKind;
  mainCheckoutPath: string;
  github: string;
  /** The entry Kiln recorded for it: set up, or holding a branch an earlier Start made. */
  entry?: RepositoryEntry;
  /** The label its messages name it by (find repositories anywhere AC-FOLDER-02); absent: its name. */
  label?: string;
}

export type OriginRead = { ok: true; value: OriginBranches } | { ok: false; error: string };

/**
 * The source material a run starts from, as the shared branch's local tip holds it (Kiln Follow Your Run UI AC-START-03):
 *
 *   { folder: "source-material/tags", shared: "develop", commit: "1a2b…", writtenAs: ["docs/prds/tags", "docs/changes/tags"] }
 */
export interface SourceMaterial {
  /** The folder every start commit must hold identically: the source folder, or a planned PRD's initiative folder. */
  folder: string;
  /** The shared branch, and its local tip, where Kiln read the material. */
  shared: string;
  commit: string;
  /** The folders a PRD written from the material would have. */
  writtenAs: string[];
}

/** Why a run can't start from a commit whose copy of the source material isn't the one the page shows; undefined when Git's trees match. */
export async function sourceCopyProblem(git: GitContext, cwd: string, material: SourceMaterial, commit: string, branch: string): Promise<string | undefined> {
  const [shown, held] = await Promise.all([material.commit, commit].map(one => runGit(git, cwd, ["rev-parse", "--verify", "--quiet", `${one}:${material.folder}`])));
  if (shown!.exitCode !== 0) return `Kiln couldn’t read ${material.folder} on ${material.shared}. Press Check again.`;
  if (held!.exitCode !== 0) return `${branch} doesn’t have ${material.folder}. Bring it up to date with ${material.shared}.`;
  if (held!.stdout.trim() === shown!.stdout.trim()) return undefined;
  // The shared branch itself, read at origin's tip: only a push or a pull settles it.
  if (branch === material.shared) return `${material.folder} on origin’s ${branch} isn’t the copy on your local ${branch}. Push or pull ${branch} so both hold the same copy.`;
  return `${material.folder} on ${branch} isn’t the copy on ${material.shared}. Bring ${branch} up to date with ${material.shared}.`;
}

export interface FieldCheckInput {
  git: GitContext;
  paths: RepositoryPaths;
  settings: Settings;
  /** The PRD directory's tree as Kiln read it, `git rev-parse HEAD:<PRD directory>`. */
  prdTree: string;
  source?: import("../requirements/stages.js").RequirementsOrigin;
  /** For a start from source material: what the base's local tip must hold. */
  material?: SourceMaterial;
  /** The PRD's repository first, then the others in list order. */
  repositories: PlannedRepository[];
  /** Each repository's origin, read once for the check; an error is its base field's message. */
  origins: Map<string, OriginRead>;
  multiRepository: boolean;
  /** Once any repository is set up, the workspace folder and feature branch are fixed. */
  workspaceFixed: boolean;
}

export interface FieldCheckOutcome {
  errors: FieldErrors;
  /** Each repository's base message other than the PRD's repository's, which is `errors.baseBranch`. */
  baseErrors: Record<string, string>;
  /** Why each repository set up already can't be read where it works, by name. */
  worktreeErrors?: Record<string, string>;
  /** Per repository not yet set up: the commit its branch would start from (the base's tip, or Kiln's own branch's commit). */
  startCommits: Record<string, string>;
  /** When the feature branch name is taken: the next free name, and whether the PRD repository's branch of that name is merged into its base (AC-BEGIN-06). */
  takenBranch?: TakenBranch;
  /** Why the PRD's repository's origin couldn't be read, while its base message says something else. */
  prdOriginUnread?: string;
  /** Every problem with a chosen existing branch, when there is more than the one its field says. */
  branchProblems?: string[];
}

export interface TakenBranch {
  name: string;
  /** The name with the next free numeric suffix, free locally and on origin in every repository checked. */
  next: string;
  merged: boolean;
}

/** Names joined as a sentence lists them: "a", "a and b", "a, b and c". */
export function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The base a repository's branch starts from: its set-up or fixed entry's, else the settings'. */
export function baseFor(repository: PlannedRepository, settings: Settings, branchFixed: boolean): string {
  const entry = repository.entry;
  if (entry && (entry.setupCompletedAt !== undefined || entry.kind === "added" || (branchFixed && entry.createdBranch !== undefined))) return entry.baseBranch;
  return repository.kind === "prd" ? settings.baseBranch : (settings.bases[repository.name] ?? "");
}

/** Where a repository's worktree goes: v1's worktree field for a one-repository PRD, else `<workspace folder>/<name>`. */
export function worktreePathFor(name: string, kind: RepositoryKind, settings: Settings, multiRepository: boolean): string {
  if (kind === "prd" && !multiRepository) return expandHome(settings.worktreePath);
  return join(expandHome(settings.workspaceFolder), name);
}

/**
 * The checks run before Start and at Start, per repository: the workspace folder (or, for a
 * one-repository PRD, v1's worktree path), the feature branch in every repository, and each
 * repository's base, each failure worded as the Documents found mockups' sources give it. A
 * repository already set up skips the checks its record answers.
 */
export async function checkFields(input: FieldCheckInput): Promise<FieldCheckOutcome> {
  const errors: FieldErrors = {};
  const baseErrors: Record<string, string> = {};
  const startCommits: Record<string, string> = {};
  let prdOriginUnread: string | undefined;
  const { settings, repositories, multiRepository } = input;
  const prd = repositories[0]!;
  const pending = repositories.filter((repository) => repository.entry?.setupCompletedAt === undefined);

  if (multiRepository) {
    if (!input.workspaceFixed) {
      const folderError = await checkWorkspaceFolder(input.git, repositories, settings.workspaceFolder);
      if (folderError) errors.workspaceFolder = folderError;
    }
    if (!errors.workspaceFolder) {
      for (const repository of pending) {
        const pathError = await checkWorktreePath(input.git, repository.mainCheckoutPath, worktreePathFor(repository.name, repository.kind, settings, true));
        if (pathError) {
          errors.workspaceFolder = pathError;
          break;
        }
      }
    }
  } else if (pending.includes(prd)) {
    const worktreeError = await checkWorktreePath(input.git, prd.mainCheckoutPath, settings.worktreePath);
    if (worktreeError) errors.worktreePath = worktreeError;
  }

  const reusable = new Map<string, boolean>();
  for (const repository of pending) reusable.set(repository.name, await isKilnsOwnBranch(input, repository, true));
  const branch = await checkBranchName(input, pending, reusable);
  if (branch) errors.featureBranch = branch.message;

  for (const repository of repositories) {
    const isPrd = repository === prd;
    if (repository.entry?.setupCompletedAt !== undefined) {
      if (isPrd) {
        const differs = await checkSetUpPrdTree(input, repository);
        if (differs) errors.baseBranch = differs;
      }
      // Every repository's origin is reached before Start, one an earlier Start set up too (Kiln Start the Build Repositories AC-SAME-01).
      const read = input.origins.get(repository.name);
      if (multiRepository && read?.ok === false) {
        const unread = `Couldn’t reach origin: ${read.error}`;
        if (!isPrd) baseErrors[repository.name] = unread;
        else if (errors.baseBranch === undefined) errors.baseBranch = unread;
        else prdOriginUnread = unread;
      }
      continue;
    }
    const base = baseFor(repository, settings, input.workspaceFixed);
    const origin = input.origins.get(repository.name);
    let message: string | undefined;
    if (base === "" && (!input.multiRepository || origin?.ok)) message = "Choose a base branch.";
    else if (!origin || !origin.ok) message = `Couldn’t reach origin: ${origin?.ok === false ? origin.error : "not read"}`;
    else {
      const tip = origin.value.branches.get(base);
      if (tip === undefined) message = `${base} isn’t on origin.`;
      else if (isPrd && input.source) {
        const local = await localBranchCommit(input.git, repository.mainCheckoutPath, base);
        if (!local || (await runGit(input.git, repository.mainCheckoutPath, ["merge-base", "--is-ancestor", tip, local])).exitCode !== 0) message = !input.material || base === input.material.shared ? `Bring the local shared branch ${base} up to date before you start.` : `Bring your local ${base} up to date with origin before you start.`;
        else if (input.material) message = await sourceCopyProblem(input.git, repository.mainCheckoutPath, input.material, local, base);
        // Source material Kiln couldn't read is said by its own check, not here.
        else if (input.source.kind === "prd") message = await startedPrdProblem(input.git, repository.mainCheckoutPath, input.source.path, defaultBaseBranch(origin.value), local, base);
        if (message === undefined) startCommits[repository.name] = local!;
      } else {
        const commit = reusable.get(repository.name) ? repository.entry!.createdBranch!.commit : tip;
        message = isPrd ? await checkPrdTreeAt(input, repository, base, commit) : await fetchIfMissing(input.git, repository.mainCheckoutPath, base, commit);
        if (message === undefined) startCommits[repository.name] = commit;
      }
    }
    if (message === undefined) continue;
    if (isPrd) errors.baseBranch = message;
    else baseErrors[repository.name] = message;
  }
  return { errors, baseErrors, startCommits, ...(prdOriginUnread === undefined ? {} : { prdOriginUnread }), ...(branch?.taken ? { takenBranch: branch.taken } : {}) };
}

/** Why a base can't start a PRD begun by hand: it doesn't hold the PRD, or not the copy on the shared branch, which is the one the page shows. */
async function startedPrdProblem(git: GitContext, cwd: string, directory: string, shared: string, commit: string, base: string): Promise<string | undefined> {
  const holds = (await runGit(git, cwd, ["--literal-pathspecs", "ls-tree", commit, "--", `${directory}/${directory.split("/").at(-1)}-prd.md`])).stdout.trim() !== "";
  if (base === shared) return holds ? undefined : `${base} no longer holds the PRD. Reopen this run before you start.`;
  const copy = await localBranchCommit(git, cwd, shared);
  // A PRD only its own branch holds has no copy on the shared branch to compare with.
  const compared = copy !== undefined && (await runGit(git, cwd, ["--literal-pathspecs", "ls-tree", copy, "--", directory])).stdout.trim() !== "";
  if (compared) return await sourceCopyProblem(git, cwd, { folder: directory, shared, commit: copy, writtenAs: [] }, commit, base);
  return holds ? undefined : `${base} doesn’t have ${directory}. Choose a base branch that holds it, or start from the branch that does.`;
}

async function checkBranchName(input: FieldCheckInput, pending: PlannedRepository[], reusable: Map<string, boolean>): Promise<{ message: string; taken?: TakenBranch } | undefined> {
  const { featureBranch, baseBranch } = input.settings;
  if (featureBranch.trim() === "") return { message: "Enter a branch name." };
  const prd = input.repositories[0]!;
  const valid = await runGit(input.git, prd.mainCheckoutPath, ["check-ref-format", "--branch", featureBranch]);
  if (valid.exitCode !== 0) return { message: "That isn’t a valid branch name." };
  const checked = pending.filter((repository) => !reusable.get(repository.name));
  const isTaken = async (repository: PlannedRepository, name: string) =>
    (await localBranchCommit(input.git, repository.mainCheckoutPath, name)) !== undefined || (input.origins.get(repository.name)?.ok === true && (input.origins.get(repository.name) as { ok: true; value: OriginBranches }).value.branches.has(name));
  const taken: string[] = [];
  for (const repository of checked) if (await isTaken(repository, featureBranch)) taken.push(repository.label ?? repository.name);
  if (taken.length === 0) return undefined;
  const next = await nextFreeName(featureBranch, async (name) => {
    for (const repository of checked) if (await isTaken(repository, name)) return true;
    return false;
  });
  // A start from source material always cuts a new branch, so its message says what the taken branch holds and offers the next free name (requirements stages AC-BEGIN-06).
  const fromSource = input.source !== undefined && input.source.kind !== "prd";
  if (!input.multiRepository) {
    const base = baseBranch || "the base branch";
    const plain = `That branch already exists. Choose a name no branch has; a new name starts this PRD over from ${base}.`;
    if (!fromSource || featureBranch === baseBranch) return { message: plain };
    const about = baseBranch ? await describeTakenBranch(input, prd, featureBranch, baseBranch) : undefined;
    if (about === undefined) return { message: plain, taken: { name: featureBranch, next, merged: false } };
    const message = about.merged
      ? `${featureBranch} already exists ${about.where}, holding nothing ${base} doesn’t have. A new name is cut from ${base}, not from that branch.`
      : `${featureBranch} already exists ${about.where}, with ${about.ahead} ${about.ahead === 1 ? "commit" : "commits"} ${base} doesn’t have; the last, “${about.subject}”, ${about.when}. Kiln won’t build on a branch it didn’t make: it may be someone’s live work. If those commits belong to this work, merge them into ${base} and reopen; a new name is cut from ${base}.`;
    return { message, taken: { name: featureBranch, next, merged: about.merged } };
  }
  return { message: `That branch already exists in ${joinNames(taken)}. Choose a name no branch has in any repository; a new name starts this PRD over from each repository’s base branch.`, ...(fromSource ? { taken: { name: featureBranch, next, merged: false } } : {}) };
}

/**
 * The name with the first numeric suffix no branch has, counting on from the name's own suffix:
 *   nextFreeName("feature/gift-cards", taken) // "feature/gift-cards-2", or "-3" when "-2" is taken too
 *   nextFreeName("feature/gift-cards-2", taken) // "feature/gift-cards-3"
 *   nextFreeName("feature/aug-3569", taken) // "feature/aug-3569-2"
 */
export async function nextFreeName(name: string, isTaken: (name: string) => Promise<boolean>): Promise<string> {
  // Only a small suffix, as this rule makes, is counted on from; a ticket or year number gets "-2" appended.
  const suffixed = /^(.*)-([2-9]|[1-9]\d)$/.exec(name);
  const stem = suffixed ? suffixed[1]! : name;
  for (let n = suffixed ? Number(suffixed[2]) + 1 : 2; ; n++) {
    const candidate = `${stem}-${n}`;
    if (!(await isTaken(candidate))) return candidate;
  }
}

/**
 * What the PRD repository's branch of a taken name holds against the base's tip on origin: where
 * it is, whether it is merged, how many commits the base lacks and its last commit. Undefined when
 * origin or the commits can't be read; the message then says only that the branch exists.
 */
async function describeTakenBranch(input: FieldCheckInput, repository: PlannedRepository, name: string, base: string): Promise<{ where: string; merged: boolean; ahead: number; subject: string; when: string } | undefined> {
  const origin = input.origins.get(repository.name);
  if (origin?.ok !== true) return undefined;
  const baseTip = origin.value.branches.get(base);
  const remote = origin.value.branches.get(name);
  const local = await localBranchCommit(input.git, repository.mainCheckoutPath, name);
  const commit = local ?? remote;
  if (baseTip === undefined || commit === undefined) return undefined;
  if (await fetchIfMissing(input.git, repository.mainCheckoutPath, base, baseTip)) return undefined;
  if (local === undefined && await fetchIfMissing(input.git, repository.mainCheckoutPath, name, commit)) return undefined;
  const where = local !== undefined && remote !== undefined ? "here and on origin" : local !== undefined ? "in this checkout" : "on origin";
  const count = await runGit(input.git, repository.mainCheckoutPath, ["rev-list", "--count", `${baseTip}..${commit}`]);
  const last = await runGit(input.git, repository.mainCheckoutPath, ["log", "-1", "--format=%s%x00%cI", commit]);
  if (count.exitCode !== 0 || last.exitCode !== 0) return undefined;
  const ahead = Number(count.stdout.trim());
  const [subject = "", date = ""] = last.stdout.trim().split("\0");
  const when = `on ${new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
  return { where, merged: ahead === 0, ahead, subject, when };
}

/**
 * Whether the feature branch in a repository is Kiln's own, made by a Start whose setup failed:
 * local, absent from origin, not checked out in any worktree, at the commit Kiln recorded, cut
 * from the same base. For the PRD's repository and a new press of Start, its commit must also
 * hold the documents Kiln read.
 */
async function isKilnsOwnBranch(input: FieldCheckInput, repository: PlannedRepository, forNewStart: boolean): Promise<boolean> {
  const created = repository.entry?.createdBranch;
  const base = baseFor(repository, input.settings, input.workspaceFixed);
  if (!created || created.name !== input.settings.featureBranch || created.baseBranch !== base) return false;
  const origin = input.origins.get(repository.name);
  const prdTree = forNewStart && repository.kind === "prd" ? { prdDirectoryFromRoot: input.paths.prdDirectoryFromRoot, tree: input.prdTree } : undefined;
  return isOwnBranchAt(input.git, repository.mainCheckoutPath, created.name, created.commit, origin?.ok ? origin.value : undefined, prdTree);
}

export async function isOwnBranchAt(
  git: GitContext,
  mainCheckoutPath: string,
  branch: string,
  commit: string,
  origin: OriginBranches | undefined,
  prdTree: { prdDirectoryFromRoot: string; tree: string } | undefined,
): Promise<boolean> {
  if ((await localBranchCommit(git, mainCheckoutPath, branch)) !== commit) return false;
  // One that couldn't be read says nothing of whose branch it is, and is reported as unread by itself.
  if (origin?.branches.has(branch)) return false;
  const worktrees = await listWorktrees(git, mainCheckoutPath);
  if (!worktrees.ok || worktrees.worktrees.some((worktree) => worktree.branch === branch)) return false;
  if (prdTree === undefined) return true;
  const tree = await runGit(git, mainCheckoutPath, ["rev-parse", `${commit}:${prdTree.prdDirectoryFromRoot}`]);
  return tree.exitCode === 0 && tree.stdout.trim() === prdTree.tree;
}

/** Brings a base's tip into the checkout when it isn't there, with v1's objects-only fetch, so `git worktree add` can start from it. */
export async function fetchIfMissing(git: GitContext, mainCheckoutPath: string, base: string, commit: string): Promise<string | undefined> {
  const present = await runGit(git, mainCheckoutPath, ["cat-file", "-e", `${commit}^{commit}`]);
  if (present.exitCode === 0) return undefined;
  const fetched = await runGit(git, mainCheckoutPath, ["fetch", "--no-write-fetch-head", "--refmap=", "origin", `refs/heads/${base}`], SETUP_TIMEOUT_MS);
  return fetched.exitCode === 0 ? undefined : `Couldn’t reach origin: ${gitError(fetched)}`;
}

/** The PRD repository's base check's last part: the commit holds exactly the PRD documents Kiln read. */
async function checkPrdTreeAt(input: FieldCheckInput, repository: PlannedRepository, base: string, commit: string): Promise<string | undefined> {
  const differs = `${base} on origin has different PRD documents from this checkout. Push them to ${base} first; every session starts from there.`;
  const fetched = await fetchIfMissing(input.git, repository.mainCheckoutPath, base, commit);
  if (fetched) return fetched;
  const tree = await runGit(input.git, repository.mainCheckoutPath, ["rev-parse", `${commit}:${input.paths.prdDirectoryFromRoot}`]);
  return tree.exitCode === 0 && tree.stdout.trim() === input.prdTree ? undefined : differs;
}

/** Once the PRD's repository is set up: the given checkout's PRD documents match the feature branch's, where sessions start. */
async function checkSetUpPrdTree(input: FieldCheckInput, repository: PlannedRepository): Promise<string | undefined> {
  const { featureBranch } = input.settings;
  const tree = await runGit(input.git, repository.mainCheckoutPath, ["rev-parse", `${featureBranch}:${input.paths.prdDirectoryFromRoot}`]);
  if (tree.exitCode === 0 && tree.stdout.trim() === input.prdTree) return undefined;
  const path = displayPath(repository.entry!.worktreePath);
  return `${repository.label ?? repository.name}’s worktree has different PRD documents from this checkout. Make the same change on ${featureBranch} in ${path}, or run kiln run from that worktree; sessions start from it.`;
}

/**
 * The workspace folder check: absolute (after `~`), missing or an empty directory, and not
 * inside any checkout of any of the PRD's repositories.
 */
export async function checkWorkspaceFolder(git: GitContext, repositories: { name: string; mainCheckoutPath: string; label?: string }[], folder: string, staleAbsent: string[] = []): Promise<string | undefined> {
  if (folder.trim() === "") return "Enter a workspace folder.";
  const expanded = expandHome(folder);
  if (!isAbsolute(expanded)) return "Enter a full path, starting with / or ~.";
  if (holdsSomething(expanded)) return "That folder already exists and isn’t empty. Choose a new one.";
  return checkWorkspaceFolderPlacement(git, repositories, expanded, staleAbsent);
}

/** Not inside any checkout of the given repositories: "That folder is inside a checkout of returns-api. Choose one outside it." */
export async function checkWorkspaceFolderPlacement(git: GitContext, repositories: { name: string; mainCheckoutPath: string; label?: string }[], folder: string, staleAbsent: string[] = []): Promise<string | undefined> {
  for (const repository of repositories) {
    const inside = await insideCheckout(git, repository.mainCheckoutPath, expandHome(folder), staleAbsent);
    // Each repository by its label (find repositories anywhere AC-FOLDER-02).
    const label = repository.label ?? repository.name;
    if (inside === "error") return `Couldn't list ${label}'s worktrees.`;
    if (inside) return `That folder is inside a checkout of ${label}. Choose one outside it.`;
  }
  return undefined;
}

/**
 * Whether the path is inside a checkout. `staleAbsent` names paths whose `prunable` record counts
 * as absent while nothing is at the path, since Start clears that record first (missing worktree
 * recovery, "Path checks with a stale record"); a record whose path holds anything still counts.
 */
export async function insideCheckout(git: GitContext, mainCheckoutPath: string, path: string, staleAbsent: string[] = []): Promise<boolean | "error"> {
  const holding = await checkoutHolding(git, mainCheckoutPath, path, staleAbsent);
  return holding === "error" ? "error" : holding !== undefined;
}

/** The checkout or worktree of a repository that a path is inside, as git lists it: `insideCheckout`, with which one it is. */
export async function checkoutHolding(git: GitContext, mainCheckoutPath: string, path: string, staleAbsent: string[] = []): Promise<WorktreeEntry | "error" | undefined> {
  const worktrees = await listWorktrees(git, mainCheckoutPath);
  if (!worktrees.ok) return "error";
  const candidate = comparable(realPathOfNearestAncestor(resolve(path)));
  const cleared = new Set(staleAbsent.map((stale) => comparable(realPathOfNearestAncestor(resolve(expandHome(stale))))));
  const absent = (worktree: WorktreeEntry) => worktree.prunable !== undefined && (cleared.has(comparable(worktree.path)) || [...cleared].some((stale) => isFolderAt(worktree.path, stale))) && !pathPresent(worktree.path);
  return worktrees.worktrees.find((worktree) => !absent(worktree) && isWithin(candidate, comparable(worktree.path)));
}

/** A path a worktree can't be made at: a file, or a folder that isn't empty. */
export function holdsSomething(path: string): boolean {
  return existsSync(path) && (!statSync(path).isDirectory() || readdirSync(path).length > 0);
}

function pathPresent(path: string): boolean {
  try { lstatSync(path); return true; } catch { return false; }
}

/** True when a path is the folder or inside it; both already made comparable. */
export function isWithin(path: string, folder: string): boolean {
  return path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep);
}

/**
 * The worktree path check: absolute (after `~`), missing or an empty directory, and not inside
 * the main checkout or any other worktree of the repository.
 */
export async function checkWorktreePath(git: GitContext, mainCheckoutPath: string, worktreePath: string, staleAbsent: string[] = []): Promise<string | undefined> {
  if (worktreePath.trim() === "") return "Enter a worktree path.";
  const expanded = expandHome(worktreePath);
  if (!isAbsolute(expanded)) return "Enter a full path, starting with / or ~.";
  if (holdsSomething(expanded)) return "That folder already exists and isn’t empty. Choose a new one.";
  const inside = await insideCheckout(git, mainCheckoutPath, expanded, staleAbsent);
  if (inside === "error") {
    const worktrees = await listWorktrees(git, mainCheckoutPath);
    return `Couldn't list the repository's worktrees: ${worktrees.ok ? "" : worktrees.error}`;
  }
  return inside ? "That folder is inside a checkout of this repository. Choose one outside it." : undefined;
}

/** The path with its nearest existing ancestor replaced by that ancestor's real path. */
export function realPathOfNearestAncestor(path: string): string {
  let existing = path;
  // A finished phase can remove its worktree after Git lists it. Resolve in one call
  // per level so the directory cannot disappear between an existence check and realpath.
  for (;;) {
    try {
      const ancestor = realpathSync.native(existing);
      return join(ancestor, relative(existing, path));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      const parent = dirname(existing);
      if (parent === existing || (code !== "ENOENT" && code !== "ENOTDIR")) throw error;
      existing = parent;
    }
  }
}

/**
 * Whether a path a record holds is the folder at `at`, given as `comparable` makes it. A folder
 * this computer won't let Kiln read is some other one: the folder at `at` was just read.
 */
export function isFolderAt(path: string, at: string): boolean {
  try { return comparable(realPathOfNearestAncestor(resolve(expandHome(path)))) === at; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === undefined) throw error;
    return comparable(expandHome(path)) === at;
  }
}

export function comparable(path: string): string {
  const normalized = resolve(path);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

/** `gitSaid`: the error is git's own words. */
export type SetupOutcome = { ok: true } | { ok: false; error: string; gitSaid?: true };

/**
 * Adds one repository's worktree once its entry holds `baseCommit`, or finishes one that was
 * interrupted: a worktree at the path on the branch is done, unless Git left it `locked
 * initializing`; Kiln's own branch with no worktree gets `git worktree add <path> <branch>`; no
 * branch gets `git worktree add --no-track -b <branch> <path> <baseCommit>`. `again` ends the
 * half-made message: "then press Start the build again." or "then ask again.". With `mark`, a
 * branch already there is Kiln's only when it was recorded, or its first reflog line says so:
 * someone else's can stand at the same commit (Kiln Start the Build Repositories AC-TAKEN-03).
 */
export async function addEntryWorktree(git: GitContext, entry: RepositoryEntry, branch: string, again: string, askOrigin = true, label = entry.name, mark?: string): Promise<SetupOutcome> {
  const path = expandHome(entry.worktreePath);
  const worktrees = await listWorktrees(git, entry.mainCheckoutPath);
  if (!worktrees.ok) return { ok: false, error: worktrees.error, gitSaid: true };
  const existing = worktrees.worktrees.find((worktree) => comparable(worktree.path) === comparable(realPathOfNearestAncestor(resolve(path))));
  if (existing?.locked === "initializing") return { ok: false, error: halfMadeMessage(entry, again, label) };
  const notKilns: SetupOutcome = { ok: false, error: entry.kind === "prd" ? `${branch} already exists and isn't the branch Kiln made.` : `${branch} already exists in ${label} and isn't the branch Kiln made.` };
  if (mark !== undefined) {
    const local = await readLocalBranch(git, entry.mainCheckoutPath, branch, mark);
    if (!local.ok) return { ok: false, error: local.error, gitSaid: true };
    if (local.tip !== undefined && ownBranchTip(entry, branch, local) === undefined) return notKilns;
  }
  if (existing && existing.branch === branch) return { ok: true };

  const baseCommit = entry.baseCommit;
  if (baseCommit === undefined) return { ok: false, error: "Kiln has no recorded commit to start the branch from." };
  const branchCommit = await localBranchCommit(git, entry.mainCheckoutPath, branch);
  let result;
  if (branchCommit === undefined) {
    // The reflog line is what tells the branch for Kiln's afterwards, also where the person's git keeps none.
    result = await runGit(git, entry.mainCheckoutPath, [...(mark === undefined ? [] : ["-c", "core.logAllRefUpdates=true"]), "worktree", "add", "--no-track", "-b", branch, path, baseCommit], SETUP_TIMEOUT_MS);
  } else {
    const ownCommit = entry.createdBranch?.name === branch ? entry.createdBranch.commit : baseCommit;
    let own: boolean;
    if (askOrigin) {
      const origin = await originBranches(git, entry.mainCheckoutPath);
      if (!origin.ok) return { ok: false, error: `Couldn’t reach origin: ${origin.error}` };
      own = await isOwnBranchAt(git, entry.mainCheckoutPath, branch, ownCommit, origin.value, undefined);
    } else {
      // An interrupted add is finished from its record: the branch is Kiln's when it is still at the recorded commit and checked out nowhere.
      const worktrees = await listWorktrees(git, entry.mainCheckoutPath);
      own = branchCommit === ownCommit && worktrees.ok && !worktrees.worktrees.some((worktree) => worktree.branch === branch);
    }
    if (!own) return notKilns;
    result = await runGit(git, entry.mainCheckoutPath, ["worktree", "add", path, branch], SETUP_TIMEOUT_MS);
  }
  if (result.exitCode !== 0) return { ok: false, error: gitError(result), gitSaid: true };
  return { ok: true };
}

export function halfMadeMessage(entry: Pick<RepositoryEntry, "name" | "mainCheckoutPath" | "worktreePath">, again: string, label = entry.name): string {
  const path = expandHome(entry.worktreePath);
  return `${label}’s worktree at ${displayPath(path)} was left half made. Remove it with git -C ${displayPath(entry.mainCheckoutPath)} worktree remove -f -f ${displayPath(path)}, ${again}`;
}

/**
 * v1's undo for one entry after its `git worktree add` failed: a branch Kiln made at the entry's
 * `baseCommit` stays as its `createdBranch`, and `baseCommit` is cleared. With `mark`, being at
 * that commit isn't enough, as in {@link addEntryWorktree}; while git can't say, the entry stays as it is.
 */
export async function undoEntry(git: GitContext, entry: RepositoryEntry, branch: string, mark?: string): Promise<void> {
  if (mark !== undefined) {
    const local = await readLocalBranch(git, entry.mainCheckoutPath, branch, mark);
    if (!local.ok) return;
    const own = ownBranchTip(entry, branch, local);
    if (own !== undefined) entry.createdBranch = { name: branch, commit: own, baseBranch: entry.baseBranch } satisfies CreatedBranch;
    delete entry.baseCommit;
    return;
  }
  const commit = await localBranchCommit(git, entry.mainCheckoutPath, branch);
  const madeByKiln = commit !== undefined && (commit === entry.baseCommit || entry.createdBranch?.commit === commit);
  if (madeByKiln) entry.createdBranch = { name: branch, commit, baseBranch: entry.baseBranch } satisfies CreatedBranch;
  delete entry.baseCommit;
}

/** True when an entry holds nothing worth keeping: no setup, no commit to start from, no branch of Kiln's. */
export function entryHoldsNothing(entry: RepositoryEntry): boolean {
  return entry.setupCompletedAt === undefined && entry.baseCommit === undefined && entry.createdBranch === undefined;
}

/** True when a press of Start the build, or a session adding the repository, began setting an entry up and what it made there hasn't been read since (Kiln Start the Build Repositories AC-LIST-03, AC-SETUP-03). */
export function isUnsettled(entry: RepositoryEntry): boolean {
  return entry.kind !== "prd" && entry.setupCompletedAt === undefined && entry.baseCommit !== undefined;
}

/** The PRD directory's tree in the checkout, `git rev-parse HEAD:<PRD directory>`. */
export async function prdTreeAtHead(git: GitContext, checkoutRoot: string, prdDirectoryFromRoot: string): Promise<string | undefined> {
  const result = await runGit(git, checkoutRoot, ["rev-parse", `HEAD:${prdDirectoryFromRoot}`]);
  return result.exitCode === 0 ? result.stdout.trim() : undefined;
}

/** A path for display: under `$HOME` as `~/…` (technical design, "Paths shown"). */
export function displayPath(path: string): string {
  const home = homedir();
  if (path === home) return "~";
  if (path.startsWith(home + sep)) return `~/${path.slice(home.length + 1).split(sep).join("/")}`;
  return path;
}
