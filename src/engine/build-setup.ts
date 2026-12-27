// Setting up the build's repositories at the final review (Kiln Start the Build Repositories
// AC-SETUP-01 to 03; technical design, "Starting the Build"): each gets its branch and worktree,
// what a setup that stops leaves behind stays usable, and one Kiln stopped during is settled when
// it opens again.

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { PrdRecord, RepositoryEntry } from "../state/records.js";
import { listWorktrees, type GitContext } from "./git-reads.js";
import type { ReviewRepository } from "./repository-check.js";
import { addEntryWorktree, comparable, entryHoldsNothing, expandHome, joinNames, realPathOfNearestAncestor, undoEntry, worktreePathFor } from "./worktree-setup.js";

export interface BuildSetupHost {
  git: GitContext;
  record: PrdRecord;
  /** Kiln is stopping: what git answers now says nothing about a repository. */
  stopping: () => boolean;
  now: () => Date;
  save: () => void;
  changed: () => void;
  setUpExisting?: (entry: RepositoryEntry, branch: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  labelOf: (entry: RepositoryEntry) => string;
}

const sentence = (text: string) => /[.!?]$/.test(text) ? text : `${text}.`;

/**
 * Why a setup stopped, as the start card says it until the next press (AC-SETUP-03):
 *
 *   setupStopped({ label: "loyalty-api", branchMade: true, error: "No space left on device", gitSaid: true }, ["notifications"])
 *   // "Kiln made loyalty-api’s branch, but couldn’t make its worktree. git said: No space left on device. notifications is set up. Start the build again, and Kiln makes only what’s missing."
 */
export function setupStopped(failed: { label: string; branchMade: boolean; error: string; gitSaid: boolean } | undefined, setUp: string[]): string {
  const why = !failed ? "Kiln stopped while it was setting up the repositories."
    : `${failed.branchMade ? `Kiln made ${failed.label}’s branch, but couldn’t make its worktree` : `Kiln couldn’t set up ${failed.label}`}${failed.gitSaid ? ". git said" : ""}: ${sentence(failed.error)}`;
  return [why, ...(setUp.length ? [`${joinNames(setUp)} ${setUp.length === 1 ? "is" : "are"} set up.`] : []), "Start the build again, and Kiln makes only what’s missing."].join(" ");
}

/** Saves why a setup stopped, with what stays of it: an entry holding nothing goes. */
function stop(host: BuildSetupHost, failed?: Parameters<typeof setupStopped>[0]): string {
  const { record } = host;
  record.repositories = record.repositories.filter((entry) => !entryHoldsNothing(entry));
  const setUp = record.repositories.filter((entry) => entry.kind !== "prd" && entry.setupCompletedAt !== undefined).map(host.labelOf);
  const reason = setupStopped(failed, setUp);
  record.requirements!.finalBuildRefusal = reason;
  host.save();
  return reason;
}

/**
 * Gives every repository that isn't set up its branch and worktree, in list order. One save
 * records them all first, each with the commit its branch starts from, and each is saved as set
 * up once its own is done. `reason` is absent when Kiln is stopping: the record is kept as it is.
 */
export async function setUpForBuild(host: BuildSetupHost, rows: readonly ReviewRepository[]): Promise<{ ok: true } | { ok: false; reason?: string }> {
  const { git, record } = host;
  const branch = record.settings.featureBranch;
  const adding = rows.filter((row) => !row.setUp).map((row): RepositoryEntry => {
    if (row.addressPath === undefined || row.mainCheckoutPath === undefined || row.startCommit === undefined) throw new Error(`Kiln has no commit to start ${row.label}’s branch from.`);
    const read = row.preview;
    const known = record.repositories.find((entry) => entry.name === row.name);
    return {
      name: row.name, ...(row.shortName === undefined ? {} : { shortName: row.shortName }), kind: "named",
      mainCheckoutPath: row.mainCheckoutPath, github: row.addressPath, baseBranch: row.baseBranch,
      ...(read?.hasBranch ? {
        runStartCommit: read.tip!, ...(read.worktree ? { adoptedWorktree: true } : {}),
        ...(record.start?.bringUpToDate && read.qualifies ? { catchUp: { from: read.tip!, to: read.baseTip! } } : {}),
      } : {}),
      worktreePath: read?.worktree?.path ?? worktreePathFor(row.name, "named", record.settings, true), baseCommit: row.startCommit,
      ...(known?.createdBranch ? { createdBranch: known.createdBranch } : {}),
    };
  });
  if (!adding.length) return { ok: true };
  if (adding.every(entry => entry.adoptedWorktree)) {
    try { mkdirSync(expandHome(record.settings.workspaceFolder), { recursive: true }); }
    catch (error) { return { ok: false, reason: stop(host, { label: "the workspace folder", branchMade: false, error: (error as Error).message, gitSaid: false }) }; }
  }
  const listed = rows.flatMap((row) => adding.find((entry) => entry.name === row.name) ?? record.repositories.find((entry) => entry.name === row.name) ?? []);
  const before = record.repositories;
  record.repositories = [...listed, ...before.filter((entry) => !listed.some((one) => one.name === entry.name))];
  // Nothing is made in git for a setup the record doesn't hold.
  try { host.save(); } catch (error) { record.repositories = before; throw error; }
  for (const entry of adding) {
    const label = rows.find((row) => row.name === entry.name)!.label;
    const outcome = entry.runStartCommit ? await host.setUpExisting!(entry, branch) : await addEntryWorktree(git, entry, branch, "then press Start the build again.", true, label);
    if (host.stopping()) return { ok: false };
    if (!outcome.ok) {
      if (entry.runStartCommit) delete entry.baseCommit;
      else await undoEntry(git, entry, branch);
      for (const later of adding.slice(adding.indexOf(entry) + 1)) delete later.baseCommit;
      return { ok: false, reason: stop(host, { label, branchMade: entry.createdBranch !== undefined, error: outcome.error, gitSaid: "gitSaid" in outcome && outcome.gitSaid === true }) };
    }
    finish(host, entry);
    host.save();
    host.changed();
  }
  return { ok: true };
}

function finish(host: BuildSetupHost, entry: RepositoryEntry): void {
  entry.setupCompletedAt = host.now().toISOString();
  delete entry.createdBranch;
}

/** An entry a setup was begun for and never finished, because Kiln stopped. */
const unfinished = (entry: RepositoryEntry): boolean => entry.setupCompletedAt === undefined && entry.baseCommit !== undefined && entry.kind === "named";

/**
 * On a new branch a finished worktree counts as set up. On an existing branch even that
 * worktree may still need catching up, so the next press must check and adopt it again. False
 * when Kiln is stopping again, so it still has to be done.
 */
export async function settleUnfinishedSetup(host: BuildSetupHost): Promise<boolean> {
  const { git, record } = host;
  const branch = record.settings.featureBranch;
  const left = record.repositories.filter(unfinished);
  if (!left.length) return true;
  for (const entry of left) {
    if (record.start?.from === "existing") { delete entry.baseCommit; continue; }
    const read = await listWorktrees(git, expandHome(entry.mainCheckoutPath));
    if (host.stopping()) return false;
    const path = comparable(realPathOfNearestAncestor(resolve(expandHome(entry.worktreePath))));
    const worktree = read.ok ? read.worktrees.find((one) => comparable(one.path) === path) : undefined;
    if (worktree && worktree.branch === branch && worktree.locked !== "initializing" && worktree.prunable === undefined) { finish(host, entry); continue; }
    if (read.ok) await undoEntry(git, entry, branch);
    else {
      // Git can't say whether Kiln made the branch, so it stays on record as one it may have made.
      entry.createdBranch ??= { name: branch, commit: entry.baseCommit!, baseBranch: entry.baseBranch };
      delete entry.baseCommit;
    }
    if (host.stopping()) return false;
  }
  stop(host);
  return true;
}
