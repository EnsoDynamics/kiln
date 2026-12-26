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

/** The folders the home scan reads at the tip of every branch. */
const TIP_FOLDERS = ["docs", "docs/prds", "docs/changes", "docs/initiatives", "source-material"] as const;
type TipFolder = (typeof TIP_FOLDERS)[number];
/** Each folder's tree at a commit, `null` where the commit doesn't have it. A folder left out is read from the commit itself. */
type FolderTrees = Partial<Record<TipFolder, string | null>>;
const treesKey = (cwd: string, commit: string) => `trees\0${cwd}\0${commit}`;

/**
 * Learns which tree each of the scan's folders is at these commits, in one Git call for all of them. The reads below then ask Git
 * once per version of a folder rather than once per branch, and not at all for a branch without it: a repository with hundreds of
 * branches otherwise takes thousands of Git calls, one after another, before its lines show. When this call fails, each read asks
 * Git for its own commit, as it does for a commit this was never called with.
 *
 *   await readFolderTrees(git, repo, [tipOfDevelop, tipOfFeature])
 */
export async function readFolderTrees(git: GitContext, cwd: string, commits: readonly string[]): Promise<void> {
  const unread = [...new Set(commits)].filter(commit => !isCached(treesKey(cwd, commit)));
  if (!unread.length) return;
  const paths = [...TIP_FOLDERS, ".gitmodules"];
  const asked = unread.flatMap(commit => paths.map(path => `${commit}:${path}`));
  const result = await runGit(git, cwd, ["cat-file", "--batch-check=%(objecttype) %(objectname)"], undefined, `${asked.join("\n")}\n`);
  // One line for each name asked, in order.
  const answers = result.stdout.split(/\r?\n/).filter(Boolean);
  if (result.exitCode !== 0 || answers.length !== asked.length) return;
  await Promise.all(unread.map((commit, at) => cached(treesKey(cwd, commit), async () => {
    const trees: FolderTrees = {};
    const answer = (path: string) => answers[at * paths.length + paths.indexOf(path)]!;
    const missing = (path: string) => answer(path) === `${commit}:${path} missing`;
    // Git calls a submodule missing too, so a commit with submodules says nothing of a folder that seems absent.
    const submodules = !missing(".gitmodules");
    for (const folder of TIP_FOLDERS) {
      const tree = /^tree ([0-9a-f]{40,64})$/.exec(answer(folder))?.[1];
      if (tree) trees[folder] = tree;
      else if (missing(folder) && !submodules) trees[folder] = null;
    }
    return trees;
  })));
}

/** A folder's tree at a commit: `null` where the commit doesn't have it, undefined where `readFolderTrees` didn't learn it. */
export function folderTreeAt(cwd: string, commit: string, folder: string): string | null | undefined {
  const kept = cache.get(treesKey(cwd, commit));
  if (kept) kept.used = Date.now();
  return (kept?.value as Record<string, string | null> | undefined)?.[folder];
}

/** What `read` finds in these folders at a commit, kept by their trees where they are known, so branches with the same copy share one read. */
function readFolders(kind: string, cwd: string, commit: string, folders: readonly string[], read: () => Promise<string[]>): Promise<string[]> {
  const trees = folders.map(folder => folderTreeAt(cwd, commit, folder));
  if (trees.every(tree => tree === null)) return Promise.resolve([]);
  const version = trees.includes(undefined) ? commit : trees.map(tree => tree ?? "-").join(",");
  return cached(`${kind}\0${cwd}\0${version}\0${folders.join(",")}`, read);
}

/** Every PRD and initiative folder at a commit, by repository path. */
export const prdFoldersAt = (git: GitContext, cwd: string, commit: string) => readFolders("dirs", cwd, commit, ["docs/prds", "docs/changes", "docs/initiatives"], async () =>
  ((await text(git, cwd, ["ls-tree", "-d", "--name-only", commit, "--", "docs/prds/", "docs/changes/", "docs/initiatives/"])) ?? "").split("\n").filter(Boolean));
/** The folders under source-material/ that the documents under docs/ name at a commit. */
export const sourceFoldersNamedAt = (git: GitContext, cwd: string, commit: string) => readFolders("mentions", cwd, commit, ["docs"], async () =>
  ((await text(git, cwd, ["grep", "-I", "-h", "-o", "-E", "-e", "source-material/[^]/[:space:]`'\"()<>|*]+", commit, "--", "docs/"])) ?? "").split("\n").filter(Boolean).map(match => match.slice("source-material/".length).replace(/[.,;:!?]+$/, "")));
/** The files under a path at a commit, by repository path. */
export const filesAt = (git: GitContext, cwd: string, commit: string, path: string) => readFolders("files", cwd, commit, [path], async () =>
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
