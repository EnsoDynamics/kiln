// Setting up the build's repositories at the final review (Kiln Start the Build Repositories
// AC-SETUP-01 to 03; technical design, "Starting the Build"): each gets its branch and worktree,
// what a setup that stops leaves behind stays usable, and one Kiln stopped during is settled when
// it opens again.

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { PrdRecord, RepositoryEntry } from "../state/records.js";
import { listWorktrees, originBranches, type GitContext } from "./git-reads.js";
import { branchMarkOf, makeBranch, ownBranchTip, readLocalBranch, type BranchMaker } from "./made-branch.js";
import { baseSetAt, type ReviewRepository } from "./repository-check.js";
import { addEntryWorktree, comparable, displayPath, entryHoldsNothing, expandHome, isUnsettled, joinNames, realPathOfNearestAncestor, worktreePathFor, type SetupOutcome } from "./worktree-setup.js";

export interface BuildSetupHost {
  git: GitContext;
  record: PrdRecord;
  /** What a branch this run makes is known by (`madeBranchMark`). */
  mark: string;
  /** Kiln is stopping: what git answers now says nothing about a repository. */
  stopping: () => boolean;
  /** A session's addition of a repository is under way. */
  adding?: () => boolean;
  now: () => Date;
  save: () => void;
  changed: () => void;
  setUpExisting?: (entry: RepositoryEntry, branch: string, maker: BranchMaker) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Records a saved catch-up whose fast-forward landed. Throws when git can't say whether it did. */
  settleCatchUp?: (entry: RepositoryEntry, branch: string) => Promise<void>;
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

/** Where an entry's worktree goes, to compare with the ones git lists. */
const worktreeFolder = (entry: RepositoryEntry): string => comparable(realPathOfNearestAncestor(resolve(expandHome(entry.worktreePath))));

/** An entry holding nothing goes. */
function tidy(record: PrdRecord): void { record.repositories = record.repositories.filter((entry) => !entryHoldsNothing(entry)); }

const setUpLabels = ({ record, labelOf }: BuildSetupHost): string[] => record.repositories.filter((entry) => entry.kind !== "prd" && entry.setupCompletedAt !== undefined).map(labelOf);

/** Saves why a setup stopped, with what stays of it. */
function stop(host: BuildSetupHost, failed?: Parameters<typeof setupStopped>[0]): string {
  const { record } = host;
  tidy(record);
  const reason = setupStopped(failed, setUpLabels(host));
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
  const { record } = host;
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
        // A worktree git finished for the branch Kiln cut, in a setup that then stopped: someone may have worked in it since.
      } : row.cut?.worktree ? { adoptedWorktree: true } : {}),
      worktreePath: read?.worktree?.path ?? worktreePathFor(row.name, "named", record.settings, true), baseCommit: row.startCommit,
      ...(known?.createdBranch ? { createdBranch: known.createdBranch, ...(baseSetAt(known) === "session" ? { baseSet: "session" as const } : {}) } : {}),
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
    const existing = entry.runStartCommit !== undefined;
    const outcome: SetupOutcome & { foreign?: true } = existing ? await host.setUpExisting!(entry, branch, makerFor(host, entry, branch)) : await cutBranch(host, entry, branch, label);
    if (host.stopping()) return { ok: false };
    if (!outcome.ok) {
      await leave(host, entry, branch);
      if (host.stopping()) return { ok: false };
      for (const later of adding.slice(adding.indexOf(entry) + 1)) dropReading(later);
      return { ok: false, reason: stop(host, { label, branchMade: !existing && entry.createdBranch !== undefined && !outcome.foreign, error: outcome.error, gitSaid: outcome.gitSaid === true }) };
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

/** Marks the branch a setup makes, and saves it on the entry before anything else is made. */
const makerFor = (host: BuildSetupHost, entry: RepositoryEntry, branch: string): BranchMaker => ({
  mark: host.mark,
  made: (commit) => { entry.createdBranch = { name: branch, commit, baseBranch: entry.baseBranch }; host.save(); },
});

/**
 * Cuts one repository's branch and adds its worktree, or goes on from the branch Kiln cut there
 * before. Someone else may have taken the name since the press's check, here or on origin: that
 * branch is left as it is (AC-TAKEN-03).
 */
async function cutBranch(host: BuildSetupHost, entry: RepositoryEntry, branch: string, label: string): Promise<SetupOutcome & { foreign?: true }> {
  const { git } = host;
  const origin = await originBranches(git, entry.mainCheckoutPath);
  if (!origin.ok) return { ok: false, error: `Couldn’t reach origin: ${origin.error}` };
  if (origin.value.branches.has(branch)) return { ok: false, foreign: true, error: `${branch} is now on origin in ${label}, and Kiln didn’t push it.` };
  const local = await readLocalBranch(git, entry.mainCheckoutPath, branch, host.mark);
  if (!local.ok) return { ok: false, error: local.error, gitSaid: true };
  const maker = makerFor(host, entry, branch);
  if (local.tip === undefined) {
    // The one an earlier press made is gone, so nothing of Kiln's is there until this one is.
    delete entry.createdBranch;
    delete entry.baseSet;
    const failed = await makeBranch(git, entry.mainCheckoutPath, branch, entry.baseCommit!, maker.mark);
    if (failed !== undefined) return { ok: false, error: failed, gitSaid: true };
    maker.made(entry.baseCommit!);
  } else {
    const own = ownBranchTip(entry, branch, local);
    if (own === undefined) return { ok: false, foreign: true, error: `${branch} already exists in ${label} and isn’t the branch Kiln made.` };
    entry.baseCommit = own;
    maker.made(own);
    const read = await listWorktrees(git, expandHome(entry.mainCheckoutPath));
    const elsewhere = read.ok ? read.worktrees.find((one) => one.branch === branch && comparable(one.path) !== worktreeFolder(entry)) : undefined;
    if (elsewhere) return { ok: false, error: `${branch} is checked out in ${displayPath(elsewhere.path)}. Switch that folder to another branch.` };
  }
  return addEntryWorktree(git, entry, branch, "then press Start the build again.", false, label);
}

/** Forgets what a press read for a repository it didn't set up; a branch Kiln made there stays on record. */
function dropReading(entry: RepositoryEntry): void {
  delete entry.baseCommit;
  delete entry.runStartCommit;
  delete entry.adoptedWorktree;
  delete entry.catchUp;
}

/**
 * Keeps what a setup that didn't finish made in one repository: the branch Kiln made, and a
 * catch-up that moved it, so the next press pushes that and the first session is told. False when
 * git can't say, and the entry then stays unsettled.
 */
async function leave(host: BuildSetupHost, entry: RepositoryEntry, branch: string): Promise<boolean> {
  const local = await readLocalBranch(host.git, entry.mainCheckoutPath, branch, branchMarkOf(entry, host.mark));
  if (!local.ok) return false;
  // A session may have asked for this one again while git answered: that addition finishes it, or has.
  if (!isUnsettled(entry)) return true;
  if (entry.kind === "added" && host.adding?.()) return false;
  if (local.madeAt !== undefined) entry.createdBranch = { name: branch, commit: local.madeAt, baseBranch: entry.baseBranch };
  else if (local.tip === undefined) delete entry.createdBranch;
  if (entry.catchUp && local.tip !== undefined) {
    try { await host.settleCatchUp!(entry, branch); } catch { return false; }
  }
  dropReading(entry);
  return true;
}

/** Whether Kiln's own branch has the worktree Kiln was making for it, finished. */
async function worktreeFinished(host: BuildSetupHost, entry: RepositoryEntry, branch: string): Promise<boolean> {
  const [local, read] = [await readLocalBranch(host.git, entry.mainCheckoutPath, branch, host.mark), await listWorktrees(host.git, expandHome(entry.mainCheckoutPath))];
  const own = local.ok ? ownBranchTip(entry, branch, local) : undefined;
  if (own === undefined || !read.ok) return false;
  const path = worktreeFolder(entry);
  const worktree = read.worktrees.find((one) => comparable(one.path) === path);
  if (!worktree || worktree.branch !== branch || worktree.locked === "initializing" || worktree.prunable !== undefined) return false;
  entry.baseCommit = own;
  return true;
}

/**
 * Settles the entries a setup was begun for and never finished, because Kiln stopped, those a session was adding included. Where Kiln
 * cut the branch, a finished worktree counts as set up; a session's stays for whoever asks for it next. Where the branch existed, even a finished
 * worktree may still need catching up, so the next press must check and adopt it again. False
 * when git couldn't answer for one, or Kiln is stopping again, so it still has to be done.
 *
 * `press`: part of a press, which says for itself why it stops.
 */
export async function settleUnfinishedSetup(host: BuildSetupHost, press = false): Promise<boolean> {
  const { record } = host;
  const branch = record.settings.featureBranch;
  const unsettled = record.repositories.filter(isUnsettled);
  // One a session is adding now is that addition's to finish.
  const left = unsettled.filter((entry) => entry.kind !== "added" || !host.adding?.());
  let settled = left.length === unsettled.length;
  if (!left.length) return settled;
  const said = setupStopped(undefined, setUpLabels(host));
  // A session's addition that stopped is no setup of the build's, so the card says nothing of it.
  const ofBuild = left.some((entry) => entry.kind === "named");
  for (const entry of left) {
    if (entry.kind === "named" && entry.runStartCommit === undefined && await worktreeFinished(host, entry, branch)) finish(host, entry);
    else if (!await leave(host, entry, branch)) settled = false;
    if (host.stopping()) return false;
  }
  const refusal = record.requirements!.finalBuildRefusal;
  // A press that failed has said more than that Kiln stopped.
  if (ofBuild && !press && (refusal === undefined || refusal === said)) stop(host);
  else { tidy(record); host.save(); }
  return settled;
}
