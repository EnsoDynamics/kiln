// The local branch Kiln makes while it sets a repository up for the build, and how it knows that
// branch again after a stop (Kiln Start the Build Repositories AC-TAKEN-03, AC-SETUP-03; technical
// design, "Starting the Build", Making the branch). The branch's first reflog line carries the
// run's mark, so one someone else made is never taken for Kiln's, whatever commit it is at.

import type { RepositoryEntry } from "../state/records.js";
import { gitError, runGit, type GitContext } from "./git-reads.js";
import { expandHome } from "./worktree-setup.js";

/** How a setup marks the branch it makes, and records it at once. */
export interface BranchMaker { mark: string; made: (commit: string) => void }

/** What the first reflog line of a branch made in this run says. */
export const madeBranchMark = (executionId: string): string => `kiln: made for run ${executionId}`;

/** What git itself writes there when it makes the branch with a worktree, given a whole commit. */
export const gitMadeMark = (commit: string): string => `branch: Created from ${commit}`;

/**
 * What the first reflog line of the branch Kiln made for an entry says. A session's
 * `kiln add-repository` has git make the branch with the worktree, and git then names the whole
 * commit it was given, which is the one the entry holds.
 */
export const branchMarkOf = (entry: RepositoryEntry, mark: string): string =>
  entry.kind === "added" && entry.createdBranch === undefined && entry.baseCommit !== undefined ? gitMadeMark(entry.baseCommit) : mark;

/**
 * Makes a local branch at `commit`, marked. Git makes it only while the checkout has none of that
 * name, so one made a moment earlier is never moved. Returns git's error, or undefined once made.
 *
 *   await makeBranch(git, "/home/me/acme/notifications", "prd/returns", "4c1e7a2…", madeBranchMark(executionId))
 */
export async function makeBranch(git: GitContext, checkout: string, branch: string, commit: string, mark: string): Promise<string | undefined> {
  // An empty old value: the branch must not exist.
  const made = await runGit(git, expandHome(checkout), ["update-ref", "--create-reflog", "-m", mark, `refs/heads/${branch}`, commit, ""]);
  return made.exitCode === 0 ? undefined : gitError(made);
}

/** A local branch as git has it: where it is, and where this run made it, if it did. `tip` is absent when there is no such branch. */
export type LocalBranch = { ok: true; tip?: string; madeAt?: string } | { ok: false; error: string };

export async function readLocalBranch(git: GitContext, checkout: string, branch: string, mark: string): Promise<LocalBranch> {
  const main = expandHome(checkout);
  const ref = `refs/heads/${branch}`;
  const read = await runGit(git, main, ["for-each-ref", "--format=%(refname) %(objectname)", ref]);
  if (read.exitCode !== 0) return { ok: false, error: gitError(read) };
  // The pattern also matches branches that go on from this one's name.
  const tip = read.stdout.split(/\r?\n/).find((line) => line.startsWith(`${ref} `))?.slice(ref.length + 1).trim();
  if (tip === undefined) return { ok: true };
  const log = await runGit(git, main, ["reflog", "show", "--format=%H %gs", ref, "--"]);
  if (log.exitCode !== 0) return { ok: false, error: gitError(log) };
  const first = log.stdout.trimEnd().split(/\r?\n/).at(-1)!;
  const space = first.indexOf(" ");
  return { ok: true, tip, ...(first.slice(space + 1) === mark ? { madeAt: first.slice(0, space) } : {}) };
}

/** Where Kiln's own branch is: still where this run made it, or where the entry records it. Undefined when the local branch isn't Kiln's, or has moved since. */
export function ownBranchTip(entry: RepositoryEntry, branch: string, local: Extract<LocalBranch, { ok: true }>): string | undefined {
  const recorded = entry.createdBranch?.name === branch ? entry.createdBranch.commit : undefined;
  return local.tip !== undefined && (local.tip === local.madeAt || local.tip === recorded) ? local.tip : undefined;
}
