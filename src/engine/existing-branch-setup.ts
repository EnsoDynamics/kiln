// One existing-branch entry's local branch and worktree (Kiln Run Restart "Start"; Kiln Pick Up Work
// Built by Hand, "Continue on a Branch"): shared by Start, which then catches the branch up, and by
// Continue on a finished run, which never does. It never resets, forces or pushes.

import { resolve } from "node:path";
import type { RepositoryEntry } from "../state/records.js";
import { checkFolder } from "./folder-check.js";
import { ensureObjects, gitError, isAncestor, listWorktrees, localBranchCommit, originBranches, runGit, shortSha, type GitContext } from "./git-reads.js";
import { makeBranch, type BranchMaker } from "./made-branch.js";
import { comparable, displayPath, expandHome, halfMadeMessage, realPathOfNearestAncestor, SETUP_TIMEOUT_MS } from "./worktree-setup.js";

/** What the person does next, in the words of the page that started this. */
export interface SetupWords { /** “then press Start the build again.” */ again: string; /** “Press Check again to see it as it stands.” */ refresh: string }

/**
 * Makes the local branch when only origin has it, checks that it is where Kiln read it, and puts its
 * worktree at the entry's path, each step skipped when its effect is already there. `maker`: the
 * final review's setup, which marks and records the local branch it makes as Kiln's.
 *
 *   await setUpExistingBranch(git, entry, "feature/return-labels", "product", { again: "then press Start the build again.", refresh: "Press Check again to see it as it stands." })
 *   // { ok: true, local: "4c1e7a2…" }
 */
export async function setUpExistingBranch(git: GitContext, entry: RepositoryEntry, branch: string, label: string, words: SetupWords, maker?: BranchMaker): Promise<{ ok: true; local: string } | { ok: false; error: string }> {
  const main = expandHome(entry.mainCheckoutPath);
  const path = expandHome(entry.worktreePath);
  const expected = new Set([entry.runStartCommit!, ...(entry.catchUp ? [entry.catchUp.to] : [])]);
  const origin = await originBranches(git, main);
  if (!origin.ok) return { ok: false, error: `Couldn’t reach origin: ${origin.error}` };
  const originTip = origin.value.branches.get(branch);
  let local = await localBranchCommit(git, main, branch);
  if (local === undefined) {
    if (originTip === undefined || !expected.has(originTip)) return { ok: false, error: `${branch} on origin moved since Kiln read it${originTip ? `: it is now at ${shortSha(originTip)}` : ""}. ${words.refresh}` };
    const failed = await ensureObjects(git, main, originTip, SETUP_TIMEOUT_MS);
    if (failed) return { ok: false, error: `Couldn’t fetch ${branch} from origin: ${gitError(failed)}` };
    // Its upstream first, so a local branch that is there has it, wherever an earlier setup stopped.
    for (const [key, value] of [[`branch.${branch}.remote`, "origin"], [`branch.${branch}.merge`, `refs/heads/${branch}`]] as const) {
      const set = await runGit(git, main, ["config", key, value]);
      if (set.exitCode !== 0) return { ok: false, error: gitError(set) };
    }
    if (maker) {
      const failed = await makeBranch(git, main, branch, originTip, maker.mark);
      if (failed !== undefined) return { ok: false, error: failed };
      maker.made(originTip);
    } else {
      const made = await runGit(git, main, ["branch", "--no-track", branch, originTip]);
      if (made.exitCode !== 0) return { ok: false, error: gitError(made) };
    }
    local = originTip;
  }
  if (!expected.has(local)) return { ok: false, error: `${branch} moved since Kiln read it: it is now at ${shortSha(local)}. ${words.refresh}` };
  if (originTip !== undefined && originTip !== local) {
    const present = await runGit(git, main, ["cat-file", "-e", `${originTip}^{commit}`]);
    if (present.exitCode !== 0 || !await isAncestor(git, main, originTip, local)) return { ok: false, error: `${branch} on origin moved ahead of, or away from, the local branch. Kiln never resets or force-pushes; ${words.refresh[0]!.toLowerCase()}${words.refresh.slice(1)}` };
  }
  const worktrees = await listWorktrees(git, main);
  if (!worktrees.ok) return { ok: false, error: worktrees.error };
  const at = worktrees.worktrees.find(worktree => comparable(worktree.path) === comparable(realPathOfNearestAncestor(resolve(path))));
  if (at?.locked === "initializing") return { ok: false, error: halfMadeMessage(entry, words.again, label) };
  if (at && at.branch === branch) {
    const check = await checkFolder(git, entry);
    if (check.state !== "in_place") return { ok: false, error: `${displayPath(path)} isn’t a worktree of ${label} on ${branch}.` };
  } else if (entry.adoptedWorktree) return { ok: false, error: `The worktree at ${displayPath(path)} is no longer on ${branch}. ${words.refresh}` };
  else {
    const added = await runGit(git, main, ["worktree", "add", path, branch], SETUP_TIMEOUT_MS);
    if (added.exitCode !== 0) return { ok: false, error: gitError(added) };
  }
  return { ok: true, local };
}
