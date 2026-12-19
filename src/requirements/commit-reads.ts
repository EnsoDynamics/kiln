// What a commit holds of a PRD's folder, read once per commit (Kiln Pick Up Work Built by Hand,
// "Choosing the Branch"): shared by the home scan, the branch choice and the hand-run audits, which
// all read the same commits. A commit never changes, so each answer is kept by the commit it read.

import { posix } from "node:path";
import { runGit, type GitContext } from "../engine/git-reads.js";
import { isPhaseFileName } from "../plan/phase-ids.js";
import { cancelledLeavesOf, leavesOf, readPhasePlan, type PlannedPhase } from "../plan/phase-plan.js";

/** How long an answer nothing asks for is kept once the cache is swept. */
export const KEPT_UNUSED_MS = 60 * 60_000;
/** The cache isn't swept until it holds this many answers. */
export const SWEEP_FROM = 5000;

const cache = new Map<string, { value: unknown; used: number }>();
let sweepAt = SWEEP_FROM;

/**
 * The answer kept for `key`, read the first time. Only answers unused for an hour are dropped, however many are in use: a scan of
 * a large folder asks for more than any fixed number, and dropping what it just read would leave its lines checking forever
 * (Kiln Home Find Your Work AC-FINISHED-01, AC-READING-02). Sweeping again only at twice what was kept keeps a read cheap.
 */
export async function cached<T>(key: string, read: () => Promise<T>): Promise<T> {
  const kept = cache.get(key);
  if (kept) { kept.used = Date.now(); return kept.value as T; }
  const value = await read();
  if (cache.size >= sweepAt) {
    const oldest = Date.now() - KEPT_UNUSED_MS;
    for (const [one, { used }] of cache) if (used < oldest) cache.delete(one);
    sweepAt = Math.max(SWEEP_FROM, cache.size * 2);
  }
  cache.set(key, { value, used: Date.now() });
  return value;
}
export const isCached = (key: string): boolean => cache.has(key);

/** A Git command's output, or undefined when it fails. */
export async function text(git: GitContext, cwd: string, args: string[]): Promise<string | undefined> {
  const result = await runGit(git, cwd, args);
  return result.exitCode === 0 ? result.stdout : undefined;
}

/** The files under a path at a commit, by repository path. */
export const filesAt = (git: GitContext, cwd: string, commit: string, path: string) => cached(`files\0${cwd}\0${commit}\0${path}`, async () =>
  ((await text(git, cwd, ["--literal-pathspecs", "ls-tree", "-r", "--name-only", "-z", commit, "--", `${path}/`])) ?? "").split("\0").filter(Boolean));
/** Each file directly in a directory at a commit, with its blob. */
export const blobsAt = (git: GitContext, cwd: string, commit: string, directory: string) => cached(`blobs\0${cwd}\0${commit}\0${directory}`, async () =>
  new Map(((await text(git, cwd, ["--literal-pathspecs", "ls-tree", "-z", commit, "--", `${directory}/`])) ?? "").split("\0").filter(Boolean).map(entry => { const [meta, file] = entry.split("\t"); return [posix.basename(file!), meta!.split(" ")[2]!] as const; })));
export const showAt = (git: GitContext, cwd: string, commit: string, file: string) => cached(`show\0${cwd}\0${commit}\0${file}`, async () => (await text(git, cwd, ["show", `${commit}:${file}`])) ?? "");
/** Whether commit `tip` holds `commit`; both are commit IDs, so the answer never changes. */
export const contains = (git: GitContext, cwd: string, tip: string, commit: string) => cached(`contains\0${cwd}\0${tip}\0${commit}`, async () => (await runGit(git, cwd, ["merge-base", "--is-ancestor", commit, tip])).exitCode === 0);

/** The eligible leaves at a commit, and whether it holds a phase plan at all: a plan whose every phase was cancelled is still phased (AC-READ-01). */
export async function leavesAt(git: GitContext, cwd: string, tip: string, directory: string): Promise<{ phased: boolean; leaves: PlannedPhase[] }> {
  const names = (await filesAt(git, cwd, tip, directory)).filter(file => posix.dirname(file) === directory).map(file => posix.basename(file)).filter(isPhaseFileName);
  if (!names.length) return { phased: false, leaves: [] };
  const plan = readPhasePlan(await Promise.all(names.map(async fileName => ({ fileName, markdown: await showAt(git, cwd, tip, `${directory}/${fileName}`) }))));
  const leaves = leavesOf(plan);
  // Only a plan that reads establishes that every phase was cancelled.
  return { phased: leaves.length > 0 || cancelledLeavesOf(plan).length > 0 && plan.problems.length === 0, leaves };
}
