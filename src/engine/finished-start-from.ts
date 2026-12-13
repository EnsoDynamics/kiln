// Start from on a finished run's page (Kiln Pick Up Work Built by Hand AC-PICKUP-01, AC-PICKUP-06;
// technical design, "Choosing the Branch" and "The Plan Check on a Finished Run"): the branches that
// hold later work on the PRD, the choice among them, and what the plan check reads of the one chosen.

import { basename, dirname, join, posix } from "node:path";
import { lineAtOrigin, type LineAtOrigin } from "../requirements/line-at-origin.js";
import { phaseWorkFiles } from "../requirements/line-copy.js";
import { writtenDirectory } from "../requirements/run-path.js";
import { structureOf } from "../plan/phase-plan.js";
import type { PrdRecord } from "../state/records.js";
import { countedWithin, handRunAt, type CountedByHand } from "./counted-audits.js";
import { gitError, originBranches, runGit, type GitContext } from "./git-reads.js";
import { reachRecordNames, type NamedRepositoryRow } from "./plan-repositories.js";
import type { PlanSource } from "./plan-reconciliation.js";
import { sameChoice } from "./new-phases-wording.js";
import { prdDeliveries } from "./prd-deliveries.js";
import { classifyBranch, commitsNotOnOrigin, existingBranchPreview, readRepositoryRefs, uncommittedFiles, uncommittedPrdProblem, type OtherPrdBranch, type RepositoryRefs, type StartPreview, type StartRepository } from "./start-from.js";
import { loopSettings } from "../state/audit-loops.js";
import { checkWorktreePath, comparable, displayPath, expandHome } from "./worktree-setup.js";

export type StartFromChoice = { branch: string } | { newFromBase: true };
/** The choice a request names, `{ branch }` or `{ newFromBase: true }` and nothing else; undefined for anything else. */
export function startFromChoice(body: unknown): StartFromChoice | undefined {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1) return undefined;
  const { branch, newFromBase } = body as { branch?: unknown; newFromBase?: unknown };
  return typeof branch === "string" && branch ? { branch } : newFromBase === true ? { newFromBase: true } : undefined;
}
/** A branch holding later work, as the page lists it: an unavailable one stays listed, with its reason (AC-FROM-03). */
export interface BranchStart {
  branch: string; available: boolean; reason?: string;
  /** Commits the branch has on this machine and origin's copy lacks, in every repository. */
  aheadOfOrigin: number;
  /** Where the branch is checked out: its worktree, or the folder holding its worktrees. */
  worktree?: string;
  /** Files with uncommitted changes there, other than the PRD's. */
  uncommittedCount: number;
  /** The PRD folder's uncommitted files, which Continue waits for. */
  prdUncommitted: string[];
}
export interface FinishedStartFrom { selected: StartFromChoice; choices: (BranchStart | { newFromBase: true })[] }

/** The finished page's branches, read before a source is chosen. */
export interface FinishedBranches {
  line: LineAtOrigin;
  repositories: StartRepository[];
  refs: Map<string, RepositoryRefs>;
  choices: BranchStart[];
  /** The branch the home's line reads. */
  lineBranch?: string;
}
export interface FinishedBranchInput {
  record: PrdRecord; stateDirectory: string; shared: string; git: GitContext; gh: string;
  others: OtherPrdBranch[]; label?: (name: string) => string;
}

/** The run's repositories as Run Restart's branch reads take them, the PRD's first. */
function runRepositories(input: FinishedBranchInput): StartRepository[] {
  const rows = input.record.repositories.map((entry): StartRepository => ({
    name: entry.name, ...(entry.shortName === undefined ? {} : { shortName: entry.shortName }), kind: entry.kind === "prd" ? "prd" : "named",
    mainCheckoutPath: entry.kind === "prd" ? input.shared : expandHome(entry.mainCheckoutPath), github: entry.github, baseBranch: entry.baseBranch,
    ...(input.label ? { label: input.label(entry.name) } : {}),
  }));
  return [...rows.filter(row => row.kind === "prd"), ...rows.filter(row => row.kind !== "prd")];
}

/**
 * The branches holding later work on a finished PRD, or undefined when its page offers no Start from:
 * none holds any, or the run's own branch still carries the delivery.
 */
export async function readFinishedBranches(input: FinishedBranchInput): Promise<FinishedBranches | undefined> {
  const { record, git, shared } = input;
  const main = comparable(shared);
  const line = await lineAtOrigin({ git, cwd: shared, directory: writtenDirectory(record), record, deliveries: prdDeliveries(record, input.stateDirectory),
    otherRunBranches: new Set(input.others.filter(other => comparable(expandHome(other.mainCheckoutPath)) === main).map(other => other.branch)) });
  const { copy } = line;
  if (!copy.holding.length || !copy.runMerged && !copy.delivered) return undefined;
  const repositories = runRepositories(input);
  const refs = new Map(await Promise.all(repositories.map(async one => [one.name, await readRepositoryRefs(git, one.mainCheckoutPath)] as const)));
  const choices: BranchStart[] = [];
  for (const { name } of copy.holding) choices.push(await branchStart(input, repositories, refs, name));
  return { line, repositories, refs, choices, ...(copy.branch && copy.kind !== "shared" && copy.kind !== "merged" ? { lineBranch: copy.branch } : {}) };
}

async function branchStart(input: FinishedBranchInput, repositories: StartRepository[], refs: Map<string, RepositoryRefs>, branch: string): Promise<BranchStart> {
  const { git } = input;
  const directory = writtenDirectory(input.record);
  const row: BranchStart = { branch, available: true, aheadOfOrigin: 0, uncommittedCount: 0, prdUncommitted: [] };
  const worktrees: { name: string; kind: StartRepository["kind"]; path: string }[] = [];
  for (const repository of repositories) {
    const one = refs.get(repository.name)!;
    const classified = await classifyBranch(git, repository, one, branch, input.others, repositories.length > 1);
    if (classified.kind === "unavailable") { row.available = false; row.reason ??= classified.reason; }
    const local = one.local.get(branch);
    if (local && one.origin) row.aheadOfOrigin += await commitsNotOnOrigin(git, repository.mainCheckoutPath, local, one.origin.branches.get(branch), one.origin.branches.get(repository.baseBranch)) ?? 0;
    if (classified.kind !== "worktree") continue;
    worktrees.push({ name: repository.name, kind: repository.kind, path: classified.path });
    const files = await uncommittedFiles(git, classified.path) ?? [];
    const ours = repository.kind === "prd" ? files.filter(file => file === directory || file.startsWith(`${directory}/`)) : [];
    row.prdUncommitted.push(...ours);
    row.uncommittedCount += files.length - ours.length;
  }
  const folders = new Set(worktrees.map(one => dirname(one.path)));
  const worktree = worktrees.length > 1 && folders.size === 1 ? [...folders][0]! : (worktrees.find(one => one.kind === "prd") ?? worktrees[0])?.path;
  if (worktree) row.worktree = worktree;
  return row;
}

/**
 * Which start applies: the one asked for while it is offered, else the person's saved choice while it is offered, else the branch the home's line
 * reads, else the first that holds later work, else a new branch from the base.
 *
 *   chooseStartFrom(branches, true, { branch: "feature/return-labels" })
 *   // { selected: { branch: "feature/return-labels" }, choices: [{ branch: "feature/return-labels", … }, { newFromBase: true }] }
 */
export function chooseStartFrom(branches: Pick<FinishedBranches, "choices" | "lineBranch">, baseUnfinished: boolean, saved: StartFromChoice | undefined, asked?: StartFromChoice): FinishedStartFrom {
  const choices: FinishedStartFrom["choices"] = [...branches.choices, ...(baseUnfinished ? [{ newFromBase: true as const }] : [])];
  const offered = (choice: StartFromChoice) => choices.some(one => sameChoice(one, choice));
  for (const choice of [asked, saved]) if (choice && offered(choice)) return { selected: choice, choices };
  const line = branches.lineBranch;
  if (line && offered({ branch: line })) return { selected: { branch: line }, choices };
  const first = branches.choices[0];
  return { selected: first ? { branch: first.branch } : { newFromBase: true }, choices };
}

/** A phase document the branch changed, when it added no phase. */
export interface ChangedPhase { id: string; title: string; change: "edited" | "cancelled" }

/** What the plan check reads of the chosen branch: its tip, Run Restart's preview of it, and what stops Continue there. */
export interface BranchSource {
  branch: string; tip: string;
  preview: StartPreview;
  problems: string[];
}

/** The chosen branch, read at one tip per repository, which everything after it uses. */
export async function readBranchSource(input: FinishedBranchInput, branches: FinishedBranches, branch: string): Promise<BranchSource> {
  const { record, git, shared } = input;
  const held = branches.line.copy.holding.find(one => one.name === branch)!;
  const directory = writtenDirectory(record);
  const preview = await existingBranchPreview({
    git, gh: input.gh, env: git.env, prdDirectoryFromRoot: directory, branch, bringUpToDate: false, repositories: branches.repositories, refs: branches.refs, others: input.others,
    // Readiness reports what it can't reach, so only the repositories found matter here.
    resolve: async phases => {
      const rows = [...(await reachRecordNames(git, record, shared, phases)).values()].flatMap(reached => reached.kind === "repository" && reached.row.found ? [reached.row] : reached.kind === "entry" ? entryRow(record, reached.name) : []);
      return { named: [...new Map(rows.map(row => [row.name, row])).values()], problems: [] };
    },
    baseOf: name => record.settings.bases[name] ?? "", ...(input.label ? { label: input.label } : {}),
  });
  const prd = preview.repositories[0]!;
  if (prd.tip && prd.tip !== held.tip) throw new Error(`source_changed: ${branch} moved during this check. Check for new phases again.`);
  const problems: string[] = [];
  if (branches.line.originError) problems.push(branches.line.originError);
  const files = prd.worktree?.prdFiles;
  if (preview.fieldError) problems.push(files?.length && preview.fieldError === uncommittedPrdProblem(prd.worktree!.path, files) ? notCommittedLine(files, displayPath(prd.worktree!.path)) : preview.fieldError);
  problems.push(...await occupiedPaths(input, preview));
  return { branch, tip: prd.tip ?? held.tip, preview, problems };
}

const entryRow = (record: PrdRecord, name: string): NamedRepositoryRow[] => {
  const entry = record.repositories.find(one => one.name === name);
  return entry && entry.kind !== "prd" ? [{ written: [name], name, shortName: entry.shortName ?? name, addressPath: entry.github, found: { name, mainCheckoutPath: entry.mainCheckoutPath, github: entry.github, ...(entry.shortName === undefined ? {} : { shortName: entry.shortName }), located: "beside" } }] : [];
};

/** “docs/changes/return-labels/phase-6-emails.md isn’t committed. Commit or discard it in ~/code/return-labels.” */
export function notCommittedLine(files: string[], worktree: string): string {
  const names = files.length === 1 ? files[0] : `${files.slice(0, -1).join(", ")} and ${files.at(-1)}`;
  return `${names} ${files.length === 1 ? "isn’t" : "aren’t"} committed. Commit or discard ${files.length === 1 ? "it" : "them"} in ${worktree}.`;
}

/** Beside worktrees in one shared folder, each repository without one gets its own folder there, which must be free. */
async function occupiedPaths(input: FinishedBranchInput, preview: StartPreview): Promise<string[]> {
  const folder = preview.workspaceFolder;
  if (!folder) return [];
  const problems: string[] = [];
  for (const repository of preview.repositories) {
    if (repository.worktree) continue;
    const path = join(folder, repository.name);
    const problem = await checkWorktreePath(input.git, repository.mainCheckoutPath, path);
    if (!problem) continue;
    const label = repository.label ?? repository.name;
    const finished = input.record.repositories.some(entry => entry.name === repository.name && comparable(expandHome(entry.worktreePath)) === comparable(path));
    problems.push(finished ? `${displayPath(path)} still holds the finished run’s worktree of ${label}. Check ${preview.branch} out there, or move that folder, then check again.` : `${label} would go in ${displayPath(path)}, beside the branch’s other worktrees. ${problem}`);
  }
  return problems;
}

/** The phase documents that make the branch later work, named by phase, for a branch that added no phase. */
export async function changedPhasesOn(input: FinishedBranchInput, branches: FinishedBranches, tip: string, candidate: PlanSource): Promise<ChangedPhase[]> {
  const { copy } = branches.line;
  const files = new Set(await phaseWorkFiles(input.git, input.shared, tip, writtenDirectory(input.record), copy.baseTips, copy.deliveredHeads));
  return structureOf(candidate.plan).filter(phase => files.has(posix.basename(phase.fileName))).map(phase => ({ id: phase.id, title: phase.title, change: phase.cancelled ? "cancelled" : "edited" }));
}

/** The audits run by hand that Continue on the branch will count, within the loop limits (AC-HAND-01). */
export async function countedOnBranch(input: FinishedBranchInput, branches: FinishedBranches, source: BranchSource): Promise<CountedByHand[]> {
  const { record, shared } = input;
  const { copy } = branches.line;
  const [prd, ...others] = source.preview.repositories;
  return countedWithin(await handRunAt({ git: input.git, cwd: shared, tip: source.tip, directory: writtenDirectory(record), branch: source.branch, own: { name: basename(shared), address: prd!.github },
    shared: async () => [...copy.baseTips, ...copy.deliveredHeads],
    alsoTips: others.flatMap(one => one.hasBranch && one.tip ? [{ checkout: expandHome(one.mainCheckoutPath), tip: one.tip, baseTips: one.baseTip ? [one.baseTip] : [] }] : []) }), loopSettings(record.settings));
}

/** Refuses a branch that moved while the check read it: its tips, never the base's, are what a branch offer stands on. */
export async function requireTipsUnmoved(git: GitContext, source: BranchSource): Promise<void> {
  for (const repository of source.preview.repositories) {
    if (!repository.hasBranch || !repository.tip) continue;
    let now: string | undefined;
    if (repository.tipFrom === "origin") {
      const origin = await originBranches(git, repository.mainCheckoutPath);
      if (!origin.ok) throw new Error(`source_unavailable: Couldn’t reach origin: ${origin.error}`);
      now = origin.value.branches.get(source.branch);
    } else {
      const read = await runGit(git, repository.mainCheckoutPath, ["rev-parse", "--verify", "--quiet", `refs/heads/${source.branch}^{commit}`]);
      if (read.exitCode !== 0 && read.exitCode !== 1) throw new Error(`Could not read ${source.branch} in ${repository.label ?? repository.name}: ${gitError(read)}`);
      now = read.stdout.trim() || undefined;
    }
    if (now !== repository.tip) throw new Error(`source_changed: ${source.branch} moved during this check. Check for new phases again.`);
  }
}
