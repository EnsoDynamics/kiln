import { inspectSource, inspectStartedPrd, sourcePath, type StartedPrd } from "./requirements/source.js";
import type { HoldingBranch } from "./requirements/branches.js";
import { lineAtOrigin } from "./requirements/line-at-origin.js";
import type { RecordedDelivery } from "./requirements/line-copy.js";
import { readGitPlan } from "./engine/completed-plan-sources.js";
import { directoryNames } from "./engine/start-from.js";
import { existsSync } from "node:fs";
import type { RequirementsOrigin } from "./requirements/stages.js";
// The start checks `kiln run` runs for a feature not started (PRD AC-START-02): the documents
// are where the Enso Method skills put them, the plan reads, every leaf cites criteria,
// dependencies point backward, the PRD's own documents are committed (AC-DIRTY-01), and the
// tools Kiln needs are there; and each repository the phase documents name is beside the PRD's
// repository (multi-repo AC-REPO-02).

import { readLinkedDocuments, type UnfollowedLink } from "./engine/plan-reconciliation.js";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseGithubOrigin } from "./github-origin.js";
import type { FoundRepository } from "./engine/repositories.js";
import { reachedBefore, resolvePlanRepositories, type NamedRepositoryRow, type PlanRepositories, type UnusableName } from "./engine/plan-repositories.js";
import { readPhasePlan, planStartProblems, phaseDocumentCount, type PhasePlan } from "./plan/phase-plan.js";
import type { PrdRecord, RepositoryEntry } from "./state/records.js";
import { displayPath } from "./engine/worktree-setup.js";
import { isPhaseFileName } from "./plan/phase-ids.js";
import { runHelper } from "./platform/helper-process.js";
import { belowMinimumProblem, compareToMinimum } from "./agents/tooling-minimums.js";
import type { PrdLocation } from "./prd-location.js";

export interface Tools {
  git: string;
  gh: string | undefined;
  claude: string | undefined;
}

export interface MissingDocument {
  /** What Kiln looked for, as the terminal mockup lists it: `technical-design.md`, `phase-*.md`. */
  name: string;
  description: string;
}

/** Each missing document, as every failed check says it: "Missing from docs/prds/gift-cards/: technical-design.md the technical design, or …". */
export const missingDocumentLines = (report: Pick<StartCheckReport, "missingDocuments">, prdDirectoryFromRoot: string): string[] =>
  report.missingDocuments.map(document => `Missing from ${prdDirectoryFromRoot}/: ${document.name} ${document.description}`);

export interface StartCheckReport {
  origin?: RequirementsOrigin;
  missingDocuments: MissingDocument[];
  /** Every other failed check, one line each, in the wording of assumptions UI-010 item 10. */
  problems: string[];
  /** The file names found. Either is absent when neither of its names is there, or when both are (a problem). */
  found: { designFile?: string; assumptionsFile?: string; phaseDocCount: number; unfollowedLinks?: UnfollowedLink[] };
  plan: PhasePlan | undefined;
  /** `<owner>/<name>` on GitHub, parsed from origin's URL, when it is there. */
  github?: string;
  /** The named repositories found, beside the PRD's repository or by their origin, in plan order. */
  repositories: FoundRepository[];
  /** Every named repository in plan order, found or asked about (find repositories anywhere AC-ASK-01). */
  named: NamedRepositoryRow[];
  /** What is wrong with the repositories the phase documents name, also in `problems`: they are this checkout's plan's, so they give way to an existing branch's own. */
  repositoryProblems?: string[];
  /** Those repositories, by the names the phase documents write, each with what is wrong. */
  unusableRepositories?: UnusableName[];
  /** What each name on the plan reached; absent while the plan doesn't read. */
  reached?: PlanRepositories;
  /** Lines for the terminal the search and the remembered answers gave. */
  lines: string[];
  /**
   * The uncommitted-files problem, also in `problems`, kept apart so a page built by a reset can let
   * it give way for a selection that adopts this checkout (run restart "A reset run from the adopted worktree").
   */
  uncommitted?: string;
  /**
   * Set when the uncommitted-changes check ran and passed: what it covered, which decides the
   * passed row's words (AC-DIRTY-03). Absent when it failed or Git's status couldn't be read.
   */
  committed?: UncommittedScope;
  /** A PRD directory with no phase documents: the branch that holds it, if one does (AC-BEGIN-04, AC-BEGIN-08). */
  startedByHand?: Pick<StartedPrd, "branch" | "holding">;
  /** A PRD with phase documents that an unmerged branch holds: the newest such branch, selected under Start from (AC-BEGIN-08). */
  holdingBranch?: HoldingBranch;
  /** The documents read from `holdingBranch`'s tip, by repository path, when the checkout doesn't have the phase plan (AC-BEGIN-08). */
  branchDocuments?: Record<string, string>;
}

/**
 * The names a document may have in the PRD directory: the bare name the Enso Method skills
 * write (`technical-design.md`), or the same name after the folder name, as the PRD's is
 * (`<folder>-technical-design.md`).
 */
function documentNames(folderName: string, bareName: string): string[] {
  return [bareName, `${folderName}-${bareName}`];
}

/**
 * What the uncommitted-changes check covers: the PRD's folder before a start (AC-DIRTY-01), or the
 * whole worktree at the final review of a requirements run, where the build carries on (AC-DIRTY-04).
 */
export type UncommittedScope = "prd-folder" | "worktree";

/** How many changed files the uncommitted-changes line names before "and N more". */
const CHANGED_FILES_NAMED = 3;

/** "a", "a and b", "a, b and c", or "a, b, c and 2 more". */
function namedFiles(changed: string[]): string {
  const named = changed.slice(0, CHANGED_FILES_NAMED);
  const rest = changed.length - named.length;
  return rest > 0 ? `${named.join(", ")} and ${rest} more` : named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named.at(-1)}` : named[0]!;
}

const fileCount = (count: number) => `${count} ${count === 1 ? "file" : "files"}`;

/**
 * Names the checkout and the first few files, so the person can find what Kiln saw:
 * "The checkout ~/devel/acme-shop has uncommitted changes in 5 files: a, b, c and 2 more."
 */
function uncommittedChangesProblem(checkoutRoot: string, changed: string[]): string {
  return `The checkout ${displayPath(checkoutRoot)} has uncommitted changes in ${fileCount(changed.length)}: ${namedFiles(changed)}.`;
}

/**
 * Names the PRD's folder and its files by their path within it (AC-DIRTY-01):
 * "docs/prds/customer-returns/ has uncommitted changes in 2 files: customer-returns-prd.md and phase-3-labels.md. Commit or discard them."
 */
function uncommittedDocumentsProblem(prdDirectoryFromRoot: string, changed: string[]): string {
  return `${prdDirectoryFromRoot}/ has uncommitted changes in ${fileCount(changed.length)}: ${namedFiles(changed)}. Commit or discard them.`;
}

/**
 * The files under `directory` that `git status --porcelain -z` reports, by their path within it,
 * each once: a file renamed within the directory by its new path, one renamed into or out of it
 * by the path that is inside.
 */
function changedIn(stdout: string, directory: string): string[] {
  const fields = stdout.split("\0");
  const inside = (path: string | undefined) => path !== undefined && path.startsWith(`${directory}/`);
  const changed: string[] = [];
  for (let at = 0; at < fields.length; at++) {
    const entry = fields[at]!;
    if (entry.length < 4) continue;
    const path = entry.slice(3);
    // A rename or copy, in the index or the worktree, is followed by its old path as a field of its own.
    const from = /[RC]/.test(entry.slice(0, 2)) ? fields[++at] : undefined;
    const named = inside(path) ? path : inside(from) ? from! : undefined;
    if (named !== undefined) changed.push(named.slice(directory.length + 1));
  }
  return changed;
}

/** A question about where a repository is never fails the start checks (AC-ASK-01). */
export function startChecksPassed(report: StartCheckReport): boolean {
  return report.missingDocuments.length === 0 && report.problems.length === 0;
}

/**
 * Runs every start check, in the checkout the path is in, and reports all failures together
 * so the person can fix them in one pass.
 */
export async function runStartChecks(location: PrdLocation, tools: Tools, env: NodeJS.ProcessEnv, nodeVersion = process.versions.node, repositoryContext: { entries?: RepositoryEntry[]; said?: Set<string>; changing?: string[]; listed?: { name: string; address: string }[]; /** Before Start: what each name on the plan last reached, which stands for `listed`. */ reachedNames?: PrdRecord["reachedNames"]; exclude?: ReadonlySet<string>; branch?: string; /** The PRD's deliveries by an earlier execution of Kiln's. */ deliveries?: readonly RecordedDelivery[]; uncommittedScope?: UncommittedScope; /** Ends the search for the named repositories, for a check a newer one replaces. */ signal?: AbortSignal } = {}): Promise<StartCheckReport> {
  const scope = repositoryContext.uncommittedScope ?? "prd-folder";
  const fromSource = sourcePath(location.prdDirectoryFromRoot);
  const gitContext = { git: tools.git, env };
  const holdingOptions = { ...(repositoryContext.exclude ? { exclude: repositoryContext.exclude } : {}), ...(repositoryContext.branch !== undefined ? { branch: repositoryContext.branch } : {}), ...(repositoryContext.deliveries ? { deliveries: repositoryContext.deliveries } : {}) };
  let fileNames = fromSource || !existsSync(location.prdDirectory) ? [] : readdirSync(location.prdDirectory);
  let phaseFileNames = fileNames.filter(isPhaseFileName);
  // A PRD directory with no phase documents, in the checkout or only on a branch, takes the requirements start checks (AC-BEGIN-04).
  let byHand = !fromSource && phaseFileNames.length === 0;
  // A directory in the checkout without its PRD still names the PRD as missing.
  const prdMissing = byHand && existsSync(location.prdDirectory) && !fileNames.includes(location.prdFileName);
  let startedRead = byHand && !prdMissing ? await inspectStartedPrd(gitContext, location.checkoutRoot, location.mainCheckoutPath, location.prdDirectoryFromRoot, holdingOptions)
    : undefined;
  const problems: string[] = [];
  let holdingBranch: HoldingBranch | undefined;
  let branchDocuments: Record<string, string> | undefined;
  let unfollowedOnBranch: UnfollowedLink[] = [];
  if (startedRead && "planOn" in startedRead) {
    // The phase plan is on the branch that holds the PRD: today's checks, read from that branch's tip (AC-BEGIN-05, AC-BEGIN-08).
    holdingBranch = startedRead.planOn;
    startedRead = undefined;
    byHand = false;
    try {
      const read = await readGitPlan(gitContext, location.checkoutRoot, location.prdDirectoryFromRoot, holdingBranch.tip);
      branchDocuments = read.source.documents;
      unfollowedOnBranch = read.unfollowed;
    } catch (error) {
      // A missing design or PRD is named by the document checks below, as for a checkout; any other failure is a problem of its own.
      if (!/^(?:Missing technical design|Expected one governing PRD) at /.test((error as Error).message)) problems.push(`${holdingBranch.name} doesn't have this PRD's documents: ${(error as Error).message}`);
      branchDocuments = {};
      const names = await runHelper(tools.git, ["--literal-pathspecs", "ls-tree", "--name-only", "-z", holdingBranch.tip, "--", `${location.prdDirectoryFromRoot}/`], { cwd: location.checkoutRoot, env });
      for (const path of names.stdout.split("\0").filter(Boolean)) {
        const shown = await runHelper(tools.git, ["show", `${holdingBranch.tip}:${path}`], { cwd: location.checkoutRoot, env });
        branchDocuments[path] = shown.exitCode === 0 ? shown.stdout : "";
      }
    }
    fileNames = directoryNames(branchDocuments, location.prdDirectoryFromRoot);
    phaseFileNames = fileNames.filter(isPhaseFileName);
  } else if (!fromSource && !byHand) {
    // Phase documents in the checkout: the branch the home's line reads is selected under Start from (Kiln Pick Up Work Built by Hand AC-PICKUP-06).
    const { copy } = await lineAtOrigin({ git: gitContext, cwd: location.checkoutRoot, directory: location.prdDirectoryFromRoot, otherRunBranches: repositoryContext.exclude ?? new Set(), ...(repositoryContext.deliveries ? { deliveries: repositoryContext.deliveries } : {}) });
    if (copy.kind === "holding") holdingBranch = copy.holding[0];
  }
  const source = fromSource || byHand;
  const input = fromSource ? await inspectSource(gitContext, location.checkoutRoot, location.prdDirectoryFromRoot) : startedRead;
  const readDocument = (fileName: string) => branchDocuments ? branchDocuments[`${location.prdDirectoryFromRoot}/${fileName}`] ?? "" : readFileSync(join(location.prdDirectory, fileName), "utf8");

  if (input && "problem" in input) problems.push(input.problem);
  // Source material and a PRD whose requirements are unfinished check their own folder, with their own line (AC-DIRTY-04).
  const folderCheckedByRead = source && scope === "prd-folder";
  const started: StartedPrd | undefined = !fromSource && input && "origin" in input ? input as StartedPrd : undefined;
  const partWay = started?.partWay ?? [];
  problems.push(...partWay);
  // Either name is the document; both at once leaves Kiln no way to tell which one is meant.
  const presentNames = (bareName: string, description: string): string[] => {
    const present = documentNames(location.folderName, bareName).filter((name) => fileNames.includes(name));
    if (present.length > 1) problems.push(`There are two ${description}s, ${present.join(" and ")}. Keep one.`);
    return present;
  };
  const designNames = presentNames("technical-design.md", "technical design");
  const assumptionsNames = presentNames("assumptions.md", "assumptions document");
  const designFile = designNames.length === 1 ? designNames[0] : undefined;
  const assumptionsFile = assumptionsNames.length === 1 ? assumptionsNames[0] : undefined;

  const missingDocuments: MissingDocument[] = [];
  if ((!source || prdMissing) && !fileNames.includes(location.prdFileName)) missingDocuments.push({ name: location.prdFileName, description: "the PRD" });
  if (!source && designNames.length === 0) {
    missingDocuments.push({ name: "technical-design.md", description: `the technical design, or ${location.folderName}-technical-design.md` });
  }
  if (!source && phaseFileNames.length === 0) missingDocuments.push({ name: "phase-*.md", description: "phase documents" });

  let plan: PhasePlan | undefined;
  if (phaseFileNames.length > 0) {
    const phaseFiles = [];
    for (const fileName of phaseFileNames) {
      try {
        phaseFiles.push({ fileName, markdown: readDocument(fileName) });
      } catch (error) {
        problems.push(`Couldn't read ${location.prdDirectoryFromRoot}/${fileName}: ${(error as Error).message}`);
      }
    }
    plan = readPhasePlan(phaseFiles);
    problems.push(...plan.problems);
    if (plan.problems.length === 0) problems.push(...planStartProblems(plan, location.prdDirectoryFromRoot));
  }

  // The named repositories' problems keep their place in the list, after the plan's.
  const repositoryProblemsAt = problems.length;
  const [gitVersion, status, originUrl, ghAuth] = await Promise.all([
    runHelper(tools.git, ["--version"], { cwd: location.checkoutRoot, env }),
    runHelper(tools.git, scope === "worktree"
      ? ["status", "--porcelain", "--untracked-files=all"]
      // Limited to the PRD's folder, Git reports a file renamed out of it as deleted there and one renamed in as added.
      : ["--literal-pathspecs", "status", "--porcelain", "-z", "--untracked-files=all", "--", `${location.prdDirectoryFromRoot}/`], { cwd: location.checkoutRoot, env }),
    runHelper(tools.git, ["remote", "get-url", "origin"], { cwd: location.checkoutRoot, env }),
    tools.gh ? runHelper(tools.gh, ["auth", "status", "--hostname", "github.com"], { cwd: location.checkoutRoot, env }) : undefined,
  ]);

  let uncommitted: string | undefined;
  let committed: UncommittedScope | undefined;
  if (status.exitCode !== 0) {
    problems.push(`Couldn't read the checkout's status: ${(status.stderr || status.failure || "").trim()}`);
  } else if (folderCheckedByRead) {
    // Passed only when the read got as far as its folder check: a read that stopped earlier, or
    // a stage part-way through, which stands in for it, says nothing about the folder.
    if (input && "origin" in input && partWay.length === 0) committed = "prd-folder";
  } else if (scope === "prd-folder") {
    // Changes anywhere else never reach the build, and Kiln says nothing about them (AC-DIRTY-02).
    const inFolder = changedIn(status.stdout, location.prdDirectoryFromRoot).sort();
    if (inFolder.length > 0) { uncommitted = uncommittedDocumentsProblem(location.prdDirectoryFromRoot, inFolder); problems.push(uncommitted); }
    else committed = "prd-folder";
  } else {
    const changed = status.stdout.split(/\r?\n/).filter((line) => line.trim() !== "").map((line) => line.slice(3));
    // A method run part-way through gives its own line in place of the uncommitted-changes line for its directory.
    const counted = partWay.length ? changed.filter(file => !file.replace(/^"|"$/g, "").startsWith(`${location.prdDirectoryFromRoot}/`)) : changed;
    if (counted.length > 0) { uncommitted = uncommittedChangesProblem(location.checkoutRoot, counted); problems.push(uncommitted); }
    else committed = "worktree";
  }

  // Node.js and Git below their minimums are start problems (AC-AGENT-05). A version Kiln can't
  // read is not: each feature then decides for itself (technical design, Version comparison).
  const node = compareToMinimum("node", nodeVersion);
  if (node.state === "below_minimum") problems.push(belowMinimumProblem("node", node.version!));
  const git = compareToMinimum("git", gitVersion.exitCode === 0 ? gitVersion.stdout : undefined);
  if (git.state === "below_minimum") problems.push(belowMinimumProblem("git", git.version!));

  if (!tools.gh) problems.push("gh isn't on the PATH.");
  if (ghAuth && ghAuth.exitCode === null) problems.push(`Couldn't check gh's sign-in: ${ghAuth.failure}`);
  else if (ghAuth && ghAuth.exitCode !== 0) problems.push("gh isn't signed in to github.com. Run gh auth login.");

  const github = originUrl.exitCode === 0 ? parseGithubOrigin(originUrl.stdout) : undefined;
  if (originUrl.exitCode !== 0) problems.push("The checkout has no origin remote.");
  else if (!github) problems.push(`origin isn't on GitHub: ${originUrl.stdout.trim()}`);

  // The named repositories, once the PRD's own address path is known (find repositories anywhere "Names").
  const lines: string[] = [];
  const reached = plan && plan.problems.length === 0
    ? await resolvePlanRepositories({
      git: { ...gitContext, ...(repositoryContext.signal ? { signal: repositoryContext.signal } : {}) },
      env,
      prd: { name: location.repositoryName, mainCheckoutPath: location.mainCheckoutPath, github: github ? `${github.owner}/${github.name}` : "" },
      entries: repositoryContext.entries ?? [],
      phases: plan.phases,
      say: (line) => lines.push(line),
      lookAgain: true,
      ...(repositoryContext.said ? { said: repositoryContext.said } : {}),
      ...(repositoryContext.changing ? { changing: repositoryContext.changing } : {}),
      ...(repositoryContext.listed ? { listed: repositoryContext.listed } : repositoryContext.reachedNames ? { listed: reachedBefore(repositoryContext.reachedNames, plan.phases, location.repositoryName) } : {}),
    })
    : undefined;
  const resolved = reached ?? { named: [], problems: [], unusable: [] };
  problems.splice(repositoryProblemsAt, 0, ...resolved.problems);
  const repositories = resolved.named.flatMap((row) => (row.found ? [row.found] : []));

  // Only once every other check passed: Documents found lists the links Kiln won't follow, and a
  // required one it can't follow is a problem here as it would be at the first plan read (AC-LINK-02, 04).
  let unfollowedLinks: UnfollowedLink[] = [];
  if (branchDocuments) unfollowedLinks = unfollowedOnBranch;
  else if (!source && missingDocuments.length === 0 && problems.length === 0) {
    try { unfollowedLinks = readLinkedDocuments(location.checkoutRoot, location.prdDirectoryFromRoot).unfollowed; }
    catch (error) { problems.push((error as Error).message); }
  }

  return {
    ...(input && "origin" in input ? { origin: input.origin } : {}),
    missingDocuments,
    problems,
    found: { ...(designFile ? { designFile } : {}), ...(assumptionsFile ? { assumptionsFile } : {}), phaseDocCount: phaseDocumentCount(phaseFileNames, plan), ...(unfollowedLinks.length ? { unfollowedLinks } : {}) },
    plan,
    ...(github ? { github: `${github.owner}/${github.name}` } : {}),
    repositories,
    named: resolved.named,
    ...(reached ? { reached } : {}),
    ...(resolved.problems.length ? { repositoryProblems: resolved.problems, unusableRepositories: resolved.unusable } : {}),
    lines,
    ...(uncommitted ? { uncommitted } : {}),
    ...(committed ? { committed } : {}),
    ...(started ? { startedByHand: { holding: started.holding, ...(started.branch ? { branch: started.branch } : {}) } } : {}),
    ...(holdingBranch ? { holdingBranch } : {}),
    ...(branchDocuments ? { branchDocuments } : {}),
  };
}
