// The Git calls the engine makes. Every one is a read, apart from setup's `git worktree add`
// (Worktree and Branch Setup), and each runs as a detached helper with a timeout.

import { runHelper, STOPPING_FAILURE, type HelperResult } from "../platform/helper-process.js";

export interface GitContext {
  git: string;
  env: NodeJS.ProcessEnv;
  /** Aborted when Kiln stops: every git call still running ends, and its result is ignored. */
  signal?: AbortSignal;
}

/**
 * The most git processes one Kiln runs at once. Spawning a process blocks Node's event loop, and a
 * home screen reading forty repositories otherwise starts a hundred at once, so its page can't
 * answer until they have all been spawned. The rest wait their turn, and a call's timeout counts from
 * when its turn comes, not from the call: a call can take longer than its timeout when many are queued.
 * Network calls share the same turns, so a hanging origin can hold slots until its calls time out.
 */
export const GIT_AT_ONCE = 16;
let running = 0;
// Two simultaneous worktree adds can read each other's half-written commondir.
// Phase setup and removal issue worktree commands from the same main checkout.
// Reserve that checkout along with a process slot so blocked calls occupy neither.
const busyCheckouts = new Set<string>();
const waiting: { checkout: string | undefined; start: () => void }[] = [];
const available = (checkout?: string) => checkout === undefined || !busyCheckouts.has(checkout);

export async function runGit(context: GitContext, cwd: string, args: string[], timeoutMs?: number, input?: string): Promise<HelperResult> {
  if (context.signal?.aborted) return { exitCode: null, stdout: "", stderr: "", failure: STOPPING_FAILURE };
  const checkout = args[0] === "worktree" ? cwd : undefined;
  const reserve = () => {
    running++;
    if (checkout !== undefined) busyCheckouts.add(checkout);
  };
  if (running >= GIT_AT_ONCE || !available(checkout)) {
    const turn = await new Promise<boolean>(resolve => {
      const onAbort = () => { waiting.splice(waiting.indexOf(call), 1); resolve(false); };
      const call = { checkout, start: () => {
        context.signal?.removeEventListener("abort", onAbort);
        reserve();
        resolve(true);
      } };
      waiting.push(call);
      context.signal?.addEventListener("abort", onAbort, { once: true });
    });
    if (!turn) return { exitCode: null, stdout: "", stderr: "", failure: STOPPING_FAILURE };
  } else reserve();
  try {
    return await runHelper(context.git, args, { cwd, env: context.env, ...(timeoutMs === undefined ? {} : { timeoutMs }), ...(input === undefined ? {} : { input }), ...(context.signal ? { signal: context.signal } : {}) });
  } finally {
    running--;
    if (checkout !== undefined) busyCheckouts.delete(checkout);
    // An occupied checkout must not block ready calls behind it.
    const next = waiting.findIndex(call => available(call.checkout));
    if (next !== -1) waiting.splice(next, 1)[0]!.start();
  }
}

/** The command's own error, for a fact shown in place of its result. */
export function gitError(result: HelperResult): string {
  const text = (result.stderr || result.failure || result.stdout || `exit code ${result.exitCode}`).trim();
  return text.split(/\r?\n/).filter((line) => line.trim() !== "").join(" ");
}

export const shortSha = (sha: string) => sha.slice(0, 7);

/** The commit a local branch points at, or undefined when there is no such branch. */
export async function localBranchCommit(context: GitContext, cwd: string, branch: string): Promise<string | undefined> {
  const result = await runGit(context, cwd, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}^{commit}`]);
  return result.exitCode === 0 ? result.stdout.trim() : undefined;
}

export interface OriginBranches {
  /** Every branch on origin, by name. */
  branches: Map<string, string>;
  /** The branch origin's HEAD points to, when it advertises one. */
  defaultBranch: string | undefined;
}

/** origin's branches and default branch in one call: `git ls-remote --symref origin HEAD 'refs/heads/*'`. */
export async function originBranches(context: GitContext, cwd: string): Promise<{ ok: true; value: OriginBranches } | { ok: false; error: string }> {
  const result = await runGit(context, cwd, ["ls-remote", "--symref", "origin", "HEAD", "refs/heads/*"]);
  if (result.exitCode !== 0) return { ok: false, error: gitError(result) };
  const branches = new Map<string, string>();
  let defaultBranch: string | undefined;
  for (const line of result.stdout.split(/\r?\n/)) {
    const symref = /^ref: refs\/heads\/(.+)\tHEAD$/.exec(line);
    if (symref) {
      defaultBranch = symref[1];
      continue;
    }
    const ref = /^([0-9a-f]{40,64})\trefs\/heads\/(.+)$/.exec(line);
    if (ref) branches.set(ref[2]!, ref[1]!);
  }
  return { ok: true, value: { branches, defaultBranch } };
}

export async function isAncestor(context: GitContext, cwd: string, ancestor: string, descendant: string): Promise<boolean> {
  return (await runGit(context, cwd, ["merge-base", "--is-ancestor", ancestor, descendant])).exitCode === 0;
}

/** Commits on the branch's first-parent chain since `from`, newest first, less those on `less` when that ref exists. */
export async function firstParentCommits(context: GitContext, cwd: string, from: string, to: string, less?: string): Promise<{ sha: string; subject: string }[]> {
  const without = less !== undefined && (await runGit(context, cwd, ["rev-parse", "--verify", "--quiet", `${less}^{commit}`])).exitCode === 0 ? [`^${less}`] : [];
  return commitsIn(context, cwd, ["--first-parent", `${from}..${to}`, ...without]);
}

/** The commits `git log` gives for a range, newest first. */
export async function commitsIn(context: GitContext, cwd: string, range: string[]): Promise<{ sha: string; subject: string }[]> {
  const result = await runGit(context, cwd, ["log", "--format=%H%x09%s", ...range]);
  if (result.exitCode !== 0) return [];
  return result.stdout
    .split(/\r?\n/)
    .filter((line) => line.includes("\t"))
    .map((line) => {
      const [sha, ...subject] = line.split("\t");
      return { sha: sha!, subject: subject.join("\t") };
    });
}

export async function firstParentCount(context: GitContext, cwd: string, from: string, to: string): Promise<number | undefined> {
  const result = await runGit(context, cwd, ["rev-list", "--first-parent", "--count", `${from}..${to}`]);
  return result.exitCode === 0 ? Number.parseInt(result.stdout.trim(), 10) : undefined;
}

export interface WorktreeEntry {
  path: string;
  branch: string | undefined;
  /** `locked` with any reason, such as `initializing` while `git worktree add` is checking out. */
  locked: string | undefined;
  /** Git's own stale marker (`prunable`), with its reason; Git also sets it when the path holds a plain folder. */
  prunable?: string;
}

/** `git worktree list --porcelain`, one entry per worktree, the main working tree first. */
export async function listWorktrees(context: GitContext, cwd: string): Promise<{ ok: true; worktrees: WorktreeEntry[] } | { ok: false; error: string }> {
  const result = await runGit(context, cwd, ["worktree", "list", "--porcelain"]);
  if (result.exitCode !== 0) return { ok: false, error: gitError(result) };
  return { ok: true, worktrees: parseWorktreeList(result.stdout) };
}

/** The entries of `git worktree list --porcelain` output. */
export function parseWorktreeList(stdout: string): WorktreeEntry[] {
  const worktrees: WorktreeEntry[] = [];
  let entry: WorktreeEntry | undefined;
  for (const line of stdout.split(/\r?\n/)) {
    if (line.startsWith("worktree ")) {
      entry = { path: line.slice("worktree ".length), branch: undefined, locked: undefined };
      worktrees.push(entry);
    } else if (entry && line.startsWith("branch refs/heads/")) {
      entry.branch = line.slice("branch refs/heads/".length);
    } else if (entry && (line === "locked" || line.startsWith("locked "))) {
      entry.locked = line.slice("locked".length).trim() || "locked";
    } else if (entry && (line === "prunable" || line.startsWith("prunable "))) {
      entry.prunable = line.slice("prunable".length).trim() || "prunable";
    }
  }
  return worktrees;
}

/**
 * Brings one commit's objects into a checkout from origin when they aren't there, writing no ref
 * (the objects-only fetch); returns the failed fetch, or undefined when the objects are present.
 */
export async function ensureObjects(context: GitContext, cwd: string, sha: string, timeoutMs?: number): Promise<HelperResult | undefined> {
  const present = await runGit(context, cwd, ["cat-file", "-e", `${sha}^{commit}`]);
  if (present.exitCode === 0) return undefined;
  const fetched = await runGit(context, cwd, ["fetch", "--no-tags", "--no-write-fetch-head", "--refmap=", "origin", sha], timeoutMs);
  return fetched.exitCode === 0 ? undefined : fetched;
}
