/** Read completed-feature candidates from immutable Git objects, without a checkout. */
import { existsSync, realpathSync } from "node:fs";
import { posix } from "node:path";
import { isPhaseFileName } from "../plan/phase-ids.js";
import { readPhasePlan, type PhaseFile } from "../plan/phase-plan.js";
import { gitError, runGit, type GitContext } from "./git-reads.js";
import { namingAnotherRepository, PHASE_LIMIT, PLAN_LIMIT, PlanCapacityError, planSourceFromDocuments, pointedAtBy, seedLinks, type PlanSource, type UnfollowedLink, type UnfollowedReason } from "./plan-reconciliation.js";
/** Git couldn't be read, as against a document that read and is wrong. */
export class GitReadError extends Error {}
export async function gitRead(git: GitContext, path: string, args: string[]): Promise<string> {
  const result = await runGit(git, path, args);
  if (result.exitCode !== 0) throw new GitReadError(`${path}: ${gitError(result)}`);
  return result.stdout;
}
export async function remoteBase(git: GitContext, path: string, branch: string, fetch = true, observe?: (revision: string) => void): Promise<string> {
  const rows = await gitRead(git, path, ["ls-remote", "origin", `refs/heads/${branch}`]);
  const revision = rows.trim().split(/\s+/)[0]!;
  if (!/^[a-f0-9]{40,64}$/.test(revision)) throw new Error(`Delivery base ${branch} is unavailable in origin for ${path}. Restore that branch and check again.`);
  observe?.(revision);
  if (fetch) await gitRead(git, path, ["fetch", "--no-tags", "--no-write-fetch-head", "origin", revision]);
  return revision;
}
/** A revision whose PRD directory holds no phase documents: it predates the plan, or the plan was never split there. */
export class NoPhaseDocumentsError extends Error {
  constructor(at: string) { super(`No phase documents ${at}`); }
}
/**
 * A plan read from one immutable revision, with the links Kiln did not follow (Kiln Linked Documents AC-LINK-01).
 * With `worktree`, the revision stands for that worktree's documents: each problem is worded as a read
 * of its files words it, so a waiver of the problem holds while the revision moves (Kiln Parallel Phases, "The plan").
 */
export async function readGitPlan(git: GitContext, path: string, directory: string, revision: string, worktree?: string): Promise<{ source: PlanSource; unfollowed: UnfollowedLink[] }> {
  if (!/^[a-f0-9]{40,64}$/.test(revision)) throw new Error("Invalid immutable plan revision.");
  const tree = await gitRead(git, path, ["ls-tree", "-r", "-z", "-l", revision]);
  const files = new Map<string, { mode: string; size: number }>();
  for (const row of tree.split("\0").filter(Boolean)) {
    const match = /^(\d+) \w+ [a-f0-9]+\s+(\d+|-)\t([\s\S]+)$/.exec(row);
    if (match) files.set(match[3]!, { mode: match[1]!, size: Number(match[2]) || 0 });
  }
  // Name what the worktree reader would see for a path the tree has no file at (AC-LINK-01).
  const folders = new Set([...files.keys()].flatMap(file => file.split("/").slice(0, -1).map((_, index, parts) => parts.slice(0, index + 1).join("/"))));
  const absentReason = (file: string): UnfollowedReason => {
    const parts = file.split("/");
    if (parts.slice(0, -1).some((_, index) => files.get(parts.slice(0, index + 1).join("/"))?.mode === "120000")) return "a symbolic link";
    return folders.has(file) ? "not a file" : "not in this repository";
  };
  const names = [...files.keys()].filter(file => posix.dirname(file) === directory).sort();
  const phases = names.filter(file => isPhaseFileName(posix.basename(file)));
  const at = worktree === undefined ? `at ${revision}:${directory}.` : `in ${worktree}/${directory}`;
  if (!phases.length) throw new NoPhaseDocumentsError(at);
  if (phases.length > PHASE_LIMIT) throw new PlanCapacityError(PHASE_LIMIT, "phase records");
  const prds = names.filter(file => file.endsWith("-prd.md"));
  if (prds.length !== 1) throw new Error(`Expected one governing PRD ${at}`);
  const seeds = new Set([...phases, ...prds, ...names.filter(file => /technical-design|assumptions|phase-plan/.test(posix.basename(file)) && file.endsWith(".md"))]);
  if (![...seeds].some(file => file.includes("technical-design"))) throw new Error(`Missing technical design ${at}`);
  let size = 0;
  const documents: Record<string, string> = {};
  const unreadable = (file: string): UnfollowedReason | undefined => {
    const info = files.get(file);
    if (!info) return absentReason(file);
    return info.mode === "120000" ? "a symbolic link" : !["100644", "100755"].includes(info.mode) ? "not a file" : undefined;
  };
  const read = async (file: string) => {
    size += files.get(file)!.size;
    if (size > PLAN_LIMIT) throw new PlanCapacityError(PLAN_LIMIT, "document bytes");
    documents[file] = await gitRead(git, path, ["show", `${revision}:${file}`]);
  };
  const required = (file: string, from?: string) => {
    const by = from === undefined ? "" : pointedAtBy(from);
    const reason = unreadable(file);
    const hint = from !== undefined && reason === "not in this repository" ? namingAnotherRepository(file) : "";
    if (worktree === undefined) return new Error(`Missing or unsafe document at ${revision}:${file}${by}. Restore the required document and check again.${hint}`);
    return new Error(reason === "a symbolic link" ? `Document symlink is not allowed: ${file}${by}` : reason === "not a file" ? `Document is not a repository file: ${file}${by}` : `Linked document is missing: ${file}${by}${hint && `.${hint}`}`);
  };
  for (const file of seeds) {
    // The phase documents come first, and a problem in their structure is the one a worktree read names.
    if (worktree !== undefined && !phases.includes(file) && Object.keys(documents).length === phases.length) requireStructure(phases.map(phase => ({ fileName: posix.basename(phase), markdown: documents[phase]! })));
    if (unreadable(file)) throw required(file);
    await read(file);
  }
  // The seeds' own links and no further (AC-LINK-06), in the order the worktree reader reads them.
  const links = seedLinks(documents);
  for (const file of links.targets) {
    const reason = unreadable(file);
    if (!reason) await read(file);
    else if (links.required.has(file)) throw required(file, links.required.get(file));
    else links.unfollow(file, reason);
  }
  return { source: planSourceFromDocuments(worktree !== undefined && existsSync(worktree) ? realpathSync(worktree) : worktree ?? path, directory, documents), unfollowed: links.unfollowed };
}

function requireStructure(files: PhaseFile[]): void {
  const { problems } = readPhasePlan(files);
  if (problems.length) throw new Error(problems.join(" "));
}

/** The phase documents at one revision, whether or not they read as a plan: what the order of a waived plan problem is taken from. */
export async function readPhaseFiles(git: GitContext, path: string, directory: string, revision: string): Promise<PhaseFile[]> {
  const names = (await gitRead(git, path, ["ls-tree", "-z", "--name-only", revision, "--", `${directory}/`])).split("\0").filter(file => isPhaseFileName(posix.basename(file)));
  return Promise.all(names.map(async file => ({ fileName: posix.basename(file), markdown: await gitRead(git, path, ["show", `${revision}:${file}`]) })));
}

/** The plan alone at one immutable revision. */
export async function observeGitPlan(git: GitContext, path: string, directory: string, revision: string): Promise<PlanSource> {
  return (await readGitPlan(git, path, directory, revision)).source;
}
