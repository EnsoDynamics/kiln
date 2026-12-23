// Where a PRD started by hand stands, and which branch holds it (Kiln Requirements Stages,
// technical design "What `kiln run` accepts": a branch that holds a PRD directory, a method run
// part-way through). Shared by `kiln run` and the home screen, which read the same Git facts.

import { posix } from "node:path";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { listWorktrees, runGit, type GitContext } from "../engine/git-reads.js";
import { isPhaseFileName } from "../plan/phase-ids.js";
import { cached, folderTreeAt } from "./commit-reads.js";

/** One branch that holds a PRD directory: its name, the ref read and that ref's tip. */
export interface HoldingBranch { name: string; ref: string; tip: string; date: number }

interface Ref { name: string; ref: string; tip: string; date: number }

/** Every local branch and every branch of origin as last fetched, `origin/HEAD` aside; never fetched. */
export async function readBranchRefs(git: GitContext, cwd: string): Promise<{ local: Map<string, Ref>; remote: Map<string, Ref> }> {
  const result = await runGit(git, cwd, ["for-each-ref", "--format=%(refname)%00%(objectname)%00%(committerdate:unix)", "refs/heads/", "refs/remotes/origin/"]);
  const local = new Map<string, Ref>();
  const remote = new Map<string, Ref>();
  if (result.exitCode !== 0) return { local, remote };
  for (const line of result.stdout.split(/\r?\n/)) {
    const [ref, tip, date] = line.split("\0");
    if (!ref || !tip) continue;
    if (ref.startsWith("refs/heads/")) { const name = ref.slice(11); local.set(name, { name, ref, tip, date: Number(date) || 0 }); }
    else if (ref !== "refs/remotes/origin/HEAD") { const name = ref.slice(20); remote.set(name, { name, ref, tip, date: Number(date) || 0 }); }
  }
  return { local, remote };
}

/** Whether a branch may hold a directory by its name: a `prd/` branch holds only the PRD it is named for. */
const namedFor = (branch: string, directory: string) => !branch.startsWith("prd/") || branch.slice(4) === posix.basename(directory);

async function treeOf(git: GitContext, cwd: string, commit: string, directory: string): Promise<string | undefined> {
  const result = await runGit(git, cwd, ["rev-parse", "--verify", "--quiet", `${commit}:${directory}`]);
  return result.exitCode === 0 ? result.stdout.trim() : undefined;
}

/**
 * The branches that hold `directory` (technical design, "A branch holds a PRD directory"): at its
 * tip the directory exists, the branch has a commit changing it that neither copy of the shared
 * branch has, and its content differs from both copies, so a branch merged by squash doesn't hold
 * it. Newest tip first. `exclude` names the branches another Kiln run started. `only` limits the
 * branches read. `delivered` are the heads a confirmed merge brought in, whose commits count as the
 * shared branch's: a squash merge leaves them out of its history (Kiln Pick Up Work Built by Hand).
 * A `prd/` branch holds only the PRD it is named for, except `own`, the branch of this directory's own run.
 *
 *   await branchesHolding(git, repo, "docs/changes/return-labels", "develop", new Set())
 *   // [{ name: "prd/return-labels", ref: "refs/heads/prd/return-labels", tip: "b83d…", date: 1795… }]
 */
export async function branchesHolding(git: GitContext, cwd: string, directory: string, shared: string, exclude: ReadonlySet<string> = new Set(), refs?: Awaited<ReturnType<typeof readBranchRefs>>, options: { only?: ReadonlySet<string>; delivered?: readonly string[]; own?: string } = {}): Promise<HoldingBranch[]> {
  const { local, remote } = refs ?? await readBranchRefs(git, cwd);
  const sharedTips = [local.get(shared)?.tip, remote.get(shared)?.tip].filter((tip): tip is string => !!tip);
  const sharedTrees = await Promise.all(sharedTips.map(tip => treeOf(git, cwd, tip, directory)));
  const held: HoldingBranch[] = [];
  for (const name of new Set([...local.keys(), ...remote.keys()])) {
    if (name === shared || exclude.has(name) || options.only && !options.only.has(name)) continue;
    if (name !== options.own && !namedFor(name, directory)) continue;
    const copies = [local.get(name), remote.get(name)].filter((copy): copy is Ref => !!copy);
    // The copy read is the one that holds it: the local one when it does, otherwise origin's.
    let read: Ref | undefined;
    for (const copy of copies) {
      const tree = await treeOf(git, cwd, copy.tip, directory);
      if (!tree || sharedTrees.some(shared => shared === tree)) continue;
      const own = await runGit(git, cwd, ["rev-list", "-1", copy.tip, ...[...sharedTips, ...options.delivered ?? []].map(tip => `^${tip}`), "--", directory]);
      if (own.exitCode === 0 && own.stdout.trim()) { read = copy; break; }
    }
    if (!read) continue;
    held.push({ name, ref: read.ref, tip: read.tip, date: read.date });
  }
  return held.sort((a, b) => b.date - a.date);
}

/**
 * The method's files that say a run is part-way through, in every worktree of the repository
 * (technical design, "A method run part-way through"): the PRD refinement's state file whenever
 * present, the design refinement's state and pending-feedback files when untracked or modified.
 * One line each, naming where and what to do.
 */
export async function partWayProblems(git: GitContext, mainCheckout: string, directory: string): Promise<string[]> {
  return (await roundsNotCommitted(git, mainCheckout, directory)).map(one => one.problem);
}

/** Each round whose work isn't committed, with its file and the line `kiln run` refuses the start with. */
export async function roundsNotCommitted(git: GitContext, mainCheckout: string, directory: string): Promise<{ file: string; problem: string }[]> {
  const listed = await listWorktrees(git, mainCheckout);
  const worktrees = listed.ok ? listed.worktrees.map(worktree => worktree.path) : [mainCheckout];
  const folder = posix.basename(directory);
  const found: { file: string; problem: string }[] = [];
  for (const worktree of worktrees) {
    const refinement = `${folder}-prd-refinement-state.md`;
    if (existsSync(join(worktree, directory, refinement))) found.push({ file: refinement, problem: `The PRD refinement is part-way through in ${worktree} with its work not committed. Resume it there and let it finish, or tell it to stop, which commits what it has. Then start again.` });
    for (const [file, line] of [
      [`${folder}-design-refinement-state.md`, `The design refinement has work since its last checkpoint in ${worktree}. Resume it there to its next checkpoint or its end. Then start again.`],
      [`${folder}-pending-feedback-changes.md`, `Stakeholder feedback is part-way through being applied in ${worktree}. Finish that round there and commit it. Then start again.`],
    ] as const) {
      if (!existsSync(join(worktree, directory, file))) continue;
      const status = await runGit(git, worktree, ["--literal-pathspecs", "status", "--porcelain", "--untracked-files=all", "--", `${directory}/${file}`]);
      if (status.exitCode !== 0 || status.stdout.trim()) found.push({ file, problem: line });
    }
  }
  return found;
}

/**
 * Where a PRD's documents stand, from its file names alone (AC-HOME-04): the documents can't
 * tell a PRD drafted from one refined, so the line names what exists. `cancelled` names the phase
 * documents the plan read as cancelled, which the plan's size leaves out and counts apart (AC-READ-01).
 *
 *   documentsStand(["return-labels-prd.md"], "return-labels")  // "PRD written, no technical design yet"
 *   documentsStand(["phase-1-a.md", "phase-2-b.md"], "x", ["phase-1-a.md", "phase-2-b.md"])  // "Phase plan of 0 written, 2 cancelled"
 */
export function documentsStand(files: string[], folder: string, cancelled: string[] = []): string {
  const phaseFiles = files.filter(isPhaseFileName);
  const out = phaseFiles.filter(file => cancelled.includes(file)).length;
  const phases = phaseFiles.length - out;
  if (phaseFiles.length) return `Phase plan of ${phases} written${out ? `, ${out} cancelled` : ""}`;
  if (files.some(file => file === "technical-design.md" || file === `${folder}-technical-design.md`)) return "Technical design written, no phase plan";
  if (files.includes(`${folder}-prd.md`)) return "PRD written, no technical design yet";
  return "No PRD written yet";
}

/** The method's files that say a round is part-way through, in the order the home line names them, with its words for each (AC-HOME-04, AC-BEGIN-04). */
export const partWayFiles = (folder: string): [string, string][] => [
  [`${folder}-prd-refinement-state.md`, "the PRD refinement part-way through"],
  [`${folder}-design-refinement-state.md`, "the design refinement part-way through"],
  [`${folder}-pending-feedback-changes.md`, "stakeholder feedback part-way through being applied"],
];

/**
 * Where a PRD's documents stand, naming a refinement or feedback round part-way through when
 * `present` holds its file (AC-HOME-04, AC-BEGIN-04).
 *
 *   standsWithRound("PRD written, no technical design yet", file => file === "return-labels-design-refinement-state.md", "return-labels")
 *   // "PRD written, no technical design yet, with the design refinement part-way through"
 */
export function standsWithRound(stands: string, present: (fileName: string) => boolean, folder: string): string {
  const round = partWayFiles(folder).find(([file]) => present(file))?.[1];
  return round ? `${stands}, with ${round}` : stands;
}

/** The file names directly in a directory at a commit. */
export async function filesAt(git: GitContext, cwd: string, commit: string, directory: string): Promise<string[]> {
  const result = await runGit(git, cwd, ["--literal-pathspecs", "ls-tree", "--name-only", "-z", commit, "--", `${directory}/`]);
  return result.exitCode === 0 ? result.stdout.split("\0").filter(Boolean).map(path => posix.basename(path)) : [];
}

/**
 * The PRD directories a branch's own commits changed, whose content differs from every copy of the shared branch. Kept by the
 * commits it read, so an unchanged branch costs nothing on the next scan.
 */
export function changedDirectories(git: GitContext, cwd: string, tip: string, sharedTips: readonly string[]): Promise<string[]> {
  // A branch whose whole copy of each folder is absent, or one the shared branch has, holds nothing that differs from every copy of it.
  const nothingOwn = ["docs/prds", "docs/changes"].every(folder => {
    const tree = folderTreeAt(cwd, tip, folder);
    return tree === null || tree !== undefined && sharedTips.some(one => folderTreeAt(cwd, one, folder) === tree);
  });
  if (nothingOwn) return Promise.resolve([]);
  return cached(`changed-directories\0${cwd}\0${tip}\0${sharedTips.join(",")}`, async () => {
    const log = await runGit(git, cwd, ["log", "--format=", "--name-only", "--no-renames", tip, ...sharedTips.map(one => `^${one}`), "--", "docs/prds", "docs/changes"]);
    const candidates = new Set(log.exitCode === 0 ? log.stdout.split(/\r?\n/).map(file => /^(docs\/(?:prds|changes)\/[^/]+)\//.exec(file)?.[1]).filter((one): one is string => !!one) : []);
    const found: string[] = [];
    for (const directory of candidates) {
      const shared = await Promise.all(sharedTips.map(one => cached(`tree\0${cwd}\0${one}\0${directory}`, () => treeOf(git, cwd, one, directory))));
      const tree = await treeOf(git, cwd, tip, directory);
      if (tree && !shared.includes(tree)) found.push(directory);
    }
    return found;
  });
}

/** Branches of one repository read at once, so one with hundreds isn't still being read long after the others. */
const BRANCHES_AT_ONCE = 8;

/**
 * Every PRD directory each branch holds, in at most one Git log per branch (the home screen's read of
 * "A branch holds a PRD directory"): the directories its commits change that neither copy of
 * the shared branch has, kept when their content differs from both copies. Newest tip first per
 * directory.
 */
export async function holdingByDirectory(git: GitContext, cwd: string, shared: string, exclude: ReadonlySet<string>, refs: Awaited<ReturnType<typeof readBranchRefs>>): Promise<Map<string, HoldingBranch[]>> {
  const { local, remote } = refs;
  const sharedTips = [local.get(shared)?.tip, remote.get(shared)?.tip].filter((tip): tip is string => !!tip);
  const held = new Map<string, HoldingBranch[]>();
  const names = [...new Set([...local.keys(), ...remote.keys()])].filter(name => name !== shared && !exclude.has(name));
  // Each branch's answer is read and kept first, several at once; the loop below then takes them in order.
  const unread = [...new Set(names.flatMap(name => [local.get(name)?.tip, remote.get(name)?.tip]).filter((tip): tip is string => !!tip))];
  await Promise.all(Array.from({ length: Math.min(BRANCHES_AT_ONCE, unread.length) }, async () => {
    for (let tip = unread.shift(); tip; tip = unread.shift()) await changedDirectories(git, cwd, tip, sharedTips);
  }));
  for (const name of names) {
    const copies = [local.get(name), remote.get(name)].filter((copy): copy is Ref => !!copy);
    // Each directory with the copy that holds it: the local one when it does, otherwise origin's.
    const directories = new Map<string, Ref>();
    for (const copy of copies) {
      for (const directory of await changedDirectories(git, cwd, copy.tip, sharedTips)) if (namedFor(name, directory) && !directories.has(directory)) directories.set(directory, copy);
    }
    for (const [directory, read] of directories) {
      const list = held.get(directory) ?? [];
      list.push({ name, ref: read.ref, tip: read.tip, date: read.date });
      held.set(directory, list);
    }
  }
  for (const list of held.values()) list.sort((a, b) => b.date - a.date);
  return held;
}
