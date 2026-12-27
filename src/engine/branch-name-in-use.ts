// A build's branch name that another branch already has in one of its repositories (Kiln Start the
// Build Repositories AC-TAKEN-01 to 03; technical design, "A Branch Name Already in Use"): where
// that branch is, what it holds that the base branch lacks, and the command that renames it.
// Reading origin's copy brings in its commits and changes no branch or remote-tracking name, and
// Kiln never runs the command.

import { ensureObjects, gitError, localBranchCommit, runGit, type GitContext, type OriginBranches } from "./git-reads.js";
import type { OtherPrdBranch } from "./start-from.js";
import { renameBranchCommand } from "./terminal-commands.js";
import { comparable, expandHome, realPathOfNearestAncestor, SETUP_TIMEOUT_MS } from "./worktree-setup.js";

export interface BranchNameInUse {
  branch: string;
  where: "checkout" | "origin" | "both";
  /** What either copy holds that the base branch on origin lacks, with the newest one's date; absent while there is no base branch to compare with. */
  commits?: { base: string; count: number; last?: string };
  /** The first free name for it. */
  free: string;
  /** Renames it, to run in a terminal. */
  command: string;
  renamesOnOrigin: boolean;
  /** Another PRD's branch, or a phase's of one, that Kiln has started. */
  otherPrd?: { feature: string; phase?: string };
}

/**
 * The branch that has the name in a repository, or undefined when neither its checkout nor origin
 * has one. `unread` when its commits couldn't be brought in from origin.
 *
 *   await readBranchNameInUse({ git, checkout: "/home/me/acme/notifications", branch: "prd/returns", base: "develop", origin, others: [] })
 *   // { branch: "prd/returns", where: "checkout", commits: { base: "develop", count: 3, last: "2026-12-02T10:15:00-05:00" }, free: "prd/returns-old", command: "cd ~/acme/notifications && git ls-remote origin HEAD && ! git ls-remote --exit-code origin refs/heads/prd/returns-old && git branch -m prd/returns prd/returns-old", renamesOnOrigin: false }
 */
export async function readBranchNameInUse(input: { git: GitContext; checkout: string; branch: string; base: string; origin: OriginBranches; others: readonly OtherPrdBranch[] }): Promise<BranchNameInUse | { unread: string } | undefined> {
  const { git, branch, origin } = input;
  const checkout = expandHome(input.checkout);
  const local = await localBranchCommit(git, checkout, branch);
  const onOrigin = origin.branches.get(branch);
  if (local === undefined && onOrigin === undefined) return undefined;
  const baseTip = origin.branches.get(input.base);
  for (const commit of [onOrigin, ...(baseTip === undefined ? [] : [baseTip])]) {
    const failed = commit === undefined ? undefined : await ensureObjects(git, checkout, commit, SETUP_TIMEOUT_MS);
    if (failed) return { unread: gitError(failed) };
  }
  let commits: BranchNameInUse["commits"];
  if (baseTip !== undefined) {
    const range = [...new Set([local, onOrigin].filter((commit) => commit !== undefined)), `^${baseTip}`];
    const [counted, last] = await Promise.all([runGit(git, checkout, ["rev-list", "--count", ...range]), runGit(git, checkout, ["log", "-1", "--format=%cI", ...range])]);
    const failed = [counted, last].find((result) => result.exitCode !== 0);
    if (failed) return { unread: gitError(failed) };
    const count = Number(counted.stdout.trim());
    commits = { base: input.base, count, ...(count > 0 ? { last: last.stdout.trim() } : {}) };
  }
  const free = await freeName(git, checkout, branch, origin);
  if (typeof free !== "string") return free;
  const main = comparable(realPathOfNearestAncestor(checkout));
  const other = input.others.find((one) => one.branch === branch && comparable(realPathOfNearestAncestor(expandHome(one.mainCheckoutPath))) === main);
  return {
    branch,
    where: local === undefined ? "origin" : onOrigin === undefined ? "checkout" : "both",
    ...(commits ? { commits } : {}),
    free,
    command: renameBranchCommand({ folder: checkout, name: branch, free, local: local !== undefined, ...(onOrigin === undefined ? {} : { originCommit: onOrigin }), follows: local !== undefined && await followsOrigin(git, checkout, branch) }),
    renamesOnOrigin: onOrigin !== undefined,
    ...(other ? { otherPrd: { feature: other.featureName, ...(other.phaseId === undefined ? {} : { phase: other.phaseId }) } } : {}),
  };
}

/** `<name>-old`, then `<name>-old-2` and so on: the first that neither the checkout nor origin has. Git also refuses a name that another branch's goes on from, as `a/b` goes on from `a`. */
async function freeName(git: GitContext, checkout: string, branch: string, origin: OriginBranches): Promise<string | { unread: string }> {
  const read = await runGit(git, checkout, ["for-each-ref", "--format=%(refname:strip=2)", "refs/heads/"]);
  if (read.exitCode !== 0) return { unread: gitError(read) };
  const names = [...read.stdout.split(/\r?\n/).filter(Boolean), ...origin.branches.keys()].map((name) => name.toLowerCase());
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? `${branch}-old` : `${branch}-old-${n}`;
    const wanted = candidate.toLowerCase();
    if (!names.some((name) => name === wanted || name.startsWith(`${wanted}/`))) return candidate;
  }
}

/** Whether the checkout's branch follows origin's of the same name. */
async function followsOrigin(git: GitContext, checkout: string, branch: string): Promise<boolean> {
  const [remote, merge] = await Promise.all(["remote", "merge"].map((key) => runGit(git, checkout, ["config", "--get", `branch.${branch}.${key}`])));
  return remote!.exitCode === 0 && remote!.stdout.trim() === "origin" && merge!.exitCode === 0 && merge!.stdout.trim() === `refs/heads/${branch}`;
}
