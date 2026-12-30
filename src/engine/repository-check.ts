// The repository check at the final review (Kiln Start the Build Repositories AC-LIST-01 to 04,
// AC-HOLD-01 to 03, AC-TAKEN-01 to 03; technical design, "The Repository Check"): every
// repository the build uses, each with its base branch and what it still needs from the person.
// It reads, and brings commits in from origin; it makes nothing.

import { existsSync, lstatSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { lastPart, readRepositoryName, sameAddressPath, shortNameIn } from "../plan/repository-names.js";
import type { ListedRepository, ReviewedPhase } from "../requirements/stages.js";
import type { RepositoryEntry, RepositoryKind, Settings } from "../state/records.js";
import { readBranchNameInUse, type BranchNameInUse } from "./branch-name-in-use.js";
import { gitError, isAncestor, listWorktrees, localBranchCommit, originBranches, runGit, type GitContext, type OriginBranches, type WorktreeEntry } from "./git-reads.js";
import { branchMarkOf, ownBranchTip, readLocalBranch } from "./made-branch.js";
import type { PlanRepositories } from "./plan-repositories.js";
import { cloneOffers, type CloneOffer } from "./repository-cloning.js";
import type { Located, Question } from "./repository-finding.js";
import { repositoriesParent } from "./repositories.js";
import { labelAmong, shortNameOf, type Labelled } from "./repository-labels.js";
import type { BaseSet } from "./setting-rows.js";
import { classifyBranch, readRepository, readRepositoryRefs, uncommittedFiles, withoutOrigin, type Classification, type PreviewRepository, type OtherPrdBranch, type RepositoryRefs, type StartRepository } from "./start-from.js";
import { otherPrdWarning } from "./taken-branch-words.js";
import { pruneWorktreesCommand, removeWorktreeCommand, unlockWorktreeCommand } from "./terminal-commands.js";
import { baseBranchChoices, checkoutHolding, comparable, defaultBaseBranch, displayPath, expandHome, fetchIfMissing, halfMadeMessage, holdsSomething, isFolderAt, isUnsettled, isWithin, realPathOfNearestAncestor, worktreePathFor, type OriginRead } from "./worktree-setup.js";

/** What a repository can need before the build can start, one entry for each. */
export type NeedKind = "where" | "which" | "origin" | "base" | "taken" | "other";

export interface RepositoryNeed {
  kind: NeedKind;
  /** The start card's sentence, and a refused press's. */
  text: string;
  /** What the repository's own row says, where that isn't the question or the branch in use. */
  detail?: string;
  /** `taken` only. */
  taken?: BranchNameInUse;
  /** Choosing another base branch settles it too, as it does every `base` need. */
  anotherBase?: true;
}

/** One repository the build uses, as the last check read it. */
export interface ReviewRepository {
  /** Kiln's name for it; what the phase documents write, for one whose name reaches nothing. */
  name: string;
  /** Kept only when it isn't `name`. */
  shortName?: string;
  label: string;
  kind: RepositoryKind;
  /** The names the phase documents write for it. */
  written: string[];
  /** Absent while its name reaches nothing. */
  addressPath?: string;
  /** Absent while Kiln asks where it is, or its name reaches nothing. */
  mainCheckoutPath?: string;
  located?: Located;
  question?: Question & { clone?: CloneOffer };
  setUp: boolean;
  /** Set up, or Kiln already made its branch, or git can't say yet whether it did. */
  baseFixed: boolean;
  /** What fixed it, where `kind` says otherwise. */
  baseSet?: RepositoryEntry["baseSet"];
  /** Empty while there is none to fill in. */
  baseBranch: string;
  /** The branches last read from its origin; absent while that couldn't be read. */
  baseBranches?: string[];
  /** The base branch Kiln fills in, from the same reading. */
  defaultBase?: string;
  /** Where its branch starts: the base branch's tip on origin, or the branch Kiln already made. */
  startCommit?: string;
  preview?: PreviewRepository;
  /** On an existing branch: the branch Kiln itself cut here in a setup that stopped, which the next press goes on from. */
  cut?: PreviewRepository;
  needs: RepositoryNeed[];
  /** No check has read it yet, so nothing here says it needs nothing. */
  unread?: true;
}

export interface RepositoryCheckInput {
  git: GitContext;
  prd: { name: string; mainCheckoutPath: string; github: string };
  /** Every repository on record, set up or holding only the branch Kiln made there. */
  entries: RepositoryEntry[];
  /** What the names on the plan reached; never one whose repositories can't be named apart. */
  reached: PlanRepositories;
  settings: Settings;
  /** The base branch chosen for a repository before, by its address. */
  chosenBase: (addressPath: string) => string | undefined;
  /** The run works on a branch that already existed, so none is in the way of its own name. */
  existingBranch: boolean;
  /** Other PRDs' branches Kiln has started. */
  others: readonly OtherPrdBranch[];
  /** What a branch this run makes is known by (`madeBranchMark`). */
  mark: string;
  /** A session's addition of a repository is under way. */
  adding?: boolean;
  /** Whether the person once told Kiln that a repository's checkout is in this folder. */
  toldWhere?: (addressPath: string, folder: string) => boolean;
}

const again = "then check again.";
/** Ends a reason that may be git's own words, so a sentence can follow it. */
const sentence = (text: string) => /[.!?]$/.test(text) ? text : `${text}.`;

/**
 * Reads every repository side by side: the PRD's first, then each the plan names, in plan order,
 * then any set up that it no longer names.
 *
 *   (await checkRepositories(input)).map(row => [row.label, row.baseBranch, row.needs.map(need => need.text)])
 *   // [["acme-shop", "develop", []], ["loyalty-api", "", ["Tell Kiln where acme/loyalty-api is, or clone it."]]]
 */
export async function checkRepositories(input: RepositoryCheckInput): Promise<ReviewRepository[]> {
  const rows = listRepositories(input);
  const checkouts = rows.flatMap((row) => row.mainCheckoutPath === undefined ? [] : [{ name: row.name, mainCheckoutPath: row.mainCheckoutPath, label: row.label }]);
  // Only a question Kiln itself asks: Change asks about one that is on this computer already.
  const missing = rows.filter((row) => row.question?.kind === "where" && row.question.field === undefined);
  const [offers] = await Promise.all([
    cloneOffers(input.git, input.prd.mainCheckoutPath, missing.map((row) => row.question!.repository)),
    ...rows.map(async (row) => {
      const entry = input.entries.find((one) => one.name === row.name);
      try {
        if (row.setUp) await readSetUp(input, row, entry!);
        else if (row.mainCheckoutPath !== undefined) await readFound(input, row, entry, checkouts);
        // Its worktree goes to the same folder wherever its checkout is. An existing branch may have a worktree elsewhere, and one Kiln began here may be its own.
        else if (!input.existingBranch && !entry) {
          const name = row.addressPath === undefined ? nameOnceReached(input, row, rows) : row.name;
          const named = { ...row, name: name ?? row.name };
          const { need } = name === undefined ? {} : await folderReading(input, named, () => readFolderItself(input, named, checkouts));
          if (need) row.needs.push(need);
        }
      } catch (error) {
        // What this computer won't let Kiln read there is this row's to put right; the others are still read.
        if ((error as NodeJS.ErrnoException).code === undefined) throw error;
        row.needs.push(unreadableNeed(row, row.mainCheckoutPath ?? workspacePath(input, row), error as Error));
      }
    }),
  ]);
  for (const row of missing) {
    const clone = offers.get(row.question!.repository);
    if (clone) row.question!.clone = clone;
  }
  // One thing to put right, whichever worktrees go there, so one row says it: the first still to be set up.
  const holder = rows.find((row) => !row.setUp && row.mainCheckoutPath !== undefined) ?? rows[0]!;
  const blocked = workspaceFolderNeed(holder, input.settings.workspaceFolder);
  if (blocked) holder.needs.push(blocked);
  return rows;
}

/**
 * The repositories in the list's order, before any is read: a repository whose checkout Kiln
 * asks about, or whose name reaches nothing, already has that need.
 */
export function listRepositories(input: Pick<RepositoryCheckInput, "prd" | "entries" | "reached" | "settings" | "chosenBase">): ReviewRepository[] {
  const rows: ReviewRepository[] = [];
  const add = (row: ReviewRepository, written?: string) => {
    // By address: a folder name that reaches nothing can be the name Kiln gives another repository.
    const same = rows.find((one) => isSameRepository(one, row));
    if (!same) rows.push(row);
    if (written !== undefined) (same ?? row).written.push(written);
  };
  const prd = input.entries.find((entry) => entry.kind === "prd");
  if (!prd) throw new Error("Kiln has no record of the PRD's repository.");
  add(entryRow(prd), prd.name);
  const parent = repositoriesParent(input.prd.mainCheckoutPath);
  for (const [written, reach] of input.reached.byName) {
    if (reach.kind === "prd") add(rows[0]!, written);
    else if (reach.kind === "entry") {
      const entry = input.entries.find((one) => one.name === reach.name)!;
      const row = entryRow(entry);
      if (!row.setUp && !row.baseFixed) row.baseBranch = input.chosenBase(entry.github) ?? "";
      add(row, written);
    } else if (reach.kind === "problem") {
      const gone = readRepositoryName(written).kind === "folder" && !existsSync(join(parent, written));
      rows.push({ name: written, label: written, kind: "named", written: [written], setUp: false, baseFixed: false, baseBranch: "", needs: [unreachedNeed(written, reach.problem, gone)] });
    } else {
      const { row } = reach;
      const address = row.found?.github ?? row.addressPath;
      // One a stopped setup began in a checkout that is gone keeps what its entry says of it.
      const begun = input.entries.find((entry) => sameAddressPath(entry.github, address));
      add({
        name: row.name, ...(row.shortName === row.name ? {} : { shortName: row.shortName }), label: row.name, kind: begun?.kind ?? "named", written: [], addressPath: address,
        ...(row.found ? { mainCheckoutPath: expandHome(row.found.mainCheckoutPath), located: row.found.located } : {}), ...(row.question ? { question: row.question } : {}),
        setUp: false, baseFixed: !!begun && baseIsFixed(begun), ...(begun?.baseSet === undefined ? {} : { baseSet: begun.baseSet }), baseBranch: begun?.baseBranch || (input.chosenBase(row.addressPath) ?? ""), needs: row.question ? [questionNeed(row.question)] : [],
      }, written);
    }
  }
  for (const entry of input.entries) if (entry.setupCompletedAt !== undefined && !rows.some((row) => isSameRepository(row, entryRow(entry)))) add(entryRow(entry));
  return finishRows(rows);
}

const isSameRepository = (a: Pick<ReviewRepository, "addressPath">, b: Pick<ReviewRepository, "addressPath">): boolean => a.addressPath !== undefined && b.addressPath !== undefined && sameAddressPath(a.addressPath, b.addressPath);

/**
 * What Kiln will call a repository, and so its worktree's folder, once the plan's name for it
 * reaches one; undefined when that can't be told yet: the name says no repository, or another has its short name.
 */
function nameOnceReached({ reached }: Pick<RepositoryCheckInput, "reached">, row: ReviewRepository, rows: readonly ReviewRepository[]): string | undefined {
  const read = readRepositoryName(row.written[0]!);
  if (read.kind === "problem") return undefined;
  const kept = read.kind === "path" ? reached.kept.find((one) => sameAddressPath(one.address, read.addressPath)) : undefined;
  if (kept) return kept.name;
  const shortOf = (written: string) => { const one = readRepositoryName(written); return one.kind === "path" ? lastPart(one.addressPath) : written; };
  const short = shortOf(row.written[0]!), same = (name: string) => name.toLowerCase() === short.toLowerCase();
  return rows.some((other) => other !== row && (other.addressPath === undefined ? same(shortOf(other.written[0]!)) : same(other.name) || same(shortNameOf(other)))) || reached.kept.some((one) => same(one.name)) ? undefined : short;
}

/** The name of a row whose name on the plan reaches nothing: another when a repository on the list is called the same, so each row keeps its own. */
export const unreachedName = (written: string, others: readonly { name: string }[]): string => others.some((other) => other.name === written) ? `${written} (not found)` : written;

export function finishRows(rows: ReviewRepository[]): ReviewRepository[] {
  for (const row of rows) if (row.addressPath === undefined) row.name = unreachedName(row.name, rows.filter((other) => other !== row));
  giveLabels(rows);
  return rows;
}

/**
 * The list while no check has read it yet: the repositories the last check listed, with any other
 * name on the plan, in plan order. Each has the base branch saved for it, if any, and is marked
 * unread, so its empty `needs` isn't taken for needing nothing. `names` are the plan's, other than the PRD's repository's.
 */
export function unreadRepositories(entries: RepositoryEntry[], { listed = [], names = [] }: { listed?: readonly ListedRepository[] | undefined; names?: readonly string[] | undefined }, chosenBase: (addressPath: string) => string | undefined): ReviewRepository[] {
  const rows = entries.filter((entry) => entry.kind === "prd").map((entry) => ({ ...entryRow(entry), written: [entry.name] }));
  const add = (row: ReviewRepository) => {
    const same = rows.find((one) => isSameRepository(one, row));
    if (same) same.written.push(...row.written.filter((name) => !same.written.includes(name)));
    else rows.push(row);
  };
  const at = (name: string, addressPath: string, written: readonly string[]): ReviewRepository => {
    const entry = entries.find((candidate) => sameAddressPath(candidate.github, addressPath));
    if (entry) return { ...entryRow(entry), written: [...written] };
    const short = shortNameIn(name, addressPath);
    return { name, ...(short === name ? {} : { shortName: short }), label: short, kind: "named", written: [...written], addressPath, setUp: false, baseFixed: false, baseBranch: chosenBase(addressPath) ?? "", needs: [] };
  };
  // One the last check couldn't look for is on the plan by a name that reached nothing, which has the row.
  for (const { name, address, written } of listed) if (written || !names.length) add(at(name, address, written ?? []));
  for (const name of names) {
    if (rows.some((row) => isNamed(row, name))) continue;
    const read = readRepositoryName(name);
    const entry = read.kind === "path" ? undefined : besideEntry(entries, name);
    if (read.kind === "path") add(at(name, read.addressPath, [name]));
    else if (entry) add({ ...entryRow(entry), written: [name] });
    else rows.push({ name, label: name, kind: "named", written: [name], setUp: false, baseFixed: false, baseBranch: "", needs: [] });
  }
  inPlanOrder(rows, names);
  for (const entry of entries) if (entry.setupCompletedAt !== undefined && !rows.some((row) => isSameRepository(row, entryRow(entry)))) rows.push(entryRow(entry));
  return finishRows(rows).map((row) => ({ ...row, unread: true as const }));
}

/**
 * The rows a check read, with every repository the plan has come to name since, unread, each at its
 * place in the plan (AC-LIST-01). `names` as for {@link unreadRepositories}; `folderAddress`: the
 * address of the checkout beside the PRD's repository that a folder name reaches. The rows given stay as they are.
 */
export function withNewlyNamed(rows: readonly ReviewRepository[], entries: RepositoryEntry[], names: readonly string[], chosenBase: (addressPath: string) => string | undefined, folderAddress: (name: string) => string | undefined): readonly ReviewRepository[] {
  const all = rows.map((row) => ({ ...row, written: [...row.written] }));
  const added = names.filter((name) => {
    if (all.some((row) => isNamed(row, name))) return false;
    const address = readRepositoryName(name).kind === "folder" ? folderAddress(name) : undefined;
    const known = address === undefined ? undefined : all.find((row) => row.addressPath !== undefined && sameAddressPath(row.addressPath, address));
    known?.written.push(name);
    return !known;
  });
  if (!added.length) return all;
  all.push(...unreadRepositories(entries, { names: added }, chosenBase).filter((row) => row.kind !== "prd" && added.some((name) => isNamed(row, name)) && !all.some((one) => isSameRepository(one, row))));
  return finishRows(inPlanOrder(all, names));
}

/** The PRD's repository, then each the plan names, in its order, then the others as they were. */
function inPlanOrder(rows: ReviewRepository[], names: readonly string[]): ReviewRepository[] {
  const place = (row: ReviewRepository) => { const first = names.findIndex((name) => isNamed(row, name)); return row.kind === "prd" ? -1 : first < 0 ? names.length : first; };
  return rows.sort((a, b) => place(a) - place(b));
}

/** The entry whose own checkout is the folder of this name beside the PRD's repository, which is all a folder name reaches. */
function besideEntry(entries: RepositoryEntry[], name: string): RepositoryEntry | undefined {
  const prd = entries.find((entry) => entry.kind === "prd");
  return prd && entries.find((entry) => comparable(expandHome(entry.mainCheckoutPath)) === comparable(join(dirname(expandHome(prd.mainCheckoutPath)), name)) && basename(expandHome(entry.mainCheckoutPath)) === name);
}

/** When a repository's base branch was fixed. */
export const baseSetAt = (row: Pick<ReviewRepository, "kind" | "baseSet">): BaseSet => row.kind === "prd" ? "run_start" : row.baseSet ?? (row.kind === "added" ? "session" : "build_start");

/** Whether a name a phase document writes is this repository's. A folder name is only the one the check found there, never another Kiln calls the same. */
export function isNamed(row: Pick<ReviewRepository, "written" | "addressPath">, written: string): boolean {
  const read = readRepositoryName(written);
  return row.written.includes(written) || row.addressPath !== undefined && read.kind === "path" && sameAddressPath(read.addressPath, row.addressPath);
}

/** The phases that change a repository, by id: each that names it, a split one included, and for the PRD's repository each leaf that names none. */
export function phasesNaming(phases: readonly Omit<ReviewedPhase, "fileName">[], row: Pick<ReviewRepository, "written" | "addressPath" | "kind">): string[] {
  return phases.filter((phase) => phase.repositories.length ? phase.repositories.some((name) => isNamed(row, name)) : row.kind === "prd" && phase.splitInto === undefined).map((phase) => phase.id);
}

export const entryRow = (entry: RepositoryEntry): ReviewRepository => ({
  name: entry.name, ...(entry.shortName === undefined ? {} : { shortName: entry.shortName }), label: entry.name, kind: entry.kind, written: [],
  addressPath: entry.github, mainCheckoutPath: expandHome(entry.mainCheckoutPath), setUp: entry.setupCompletedAt !== undefined,
  baseFixed: baseIsFixed(entry), ...(entry.baseSet === undefined ? {} : { baseSet: entry.baseSet }), baseBranch: entry.baseBranch, needs: [],
});

/** Whether a repository's base branch, and its checkout, can't change any more: it is set up, or Kiln has made its branch or may have. */
export const baseIsFixed = (entry: RepositoryEntry): boolean => entry.setupCompletedAt !== undefined || entry.createdBranch !== undefined || isUnsettled(entry);

/** Each repository by its short name, or by its address while another shares that. */
function giveLabels(rows: ReviewRepository[]): void {
  const labelled: Labelled[] = rows.flatMap((row) => row.addressPath === undefined ? [] : [{ shortName: shortNameOf(row), addressPath: row.addressPath }]);
  for (const row of rows) if (row.addressPath !== undefined) row.label = labelAmong({ shortName: shortNameOf(row), addressPath: row.addressPath }, labelled);
}

/** What the start card says of a question, at either start: one Change opened is about a repository that is on this computer already. */
export function questionNeed(question: Pick<Question, "kind" | "repository" | "field">): RepositoryNeed {
  if (question.kind === "which") return { kind: "which", text: `Choose which checkout of ${question.repository} Kiln uses.` };
  return { kind: "where", text: question.field === undefined ? `Tell Kiln where ${question.repository} is, or clone it.` : `Tell Kiln where ${question.repository} is.` };
}

/** A name on the plan that reaches no repository; `gone`: the folder it names isn't there. */
function unreachedNeed(written: string, problem: string, gone: boolean): RepositoryNeed {
  const detail = `${sentence(problem)} ${gone ? "Put its checkout there" : "Fix that"}, ${again}`;
  return { kind: "other", text: `${written}: ${detail}`, detail };
}

const other = (row: ReviewRepository, detail: string): RepositoryNeed => ({ kind: "other", text: `${row.label}: ${detail}`, detail });

/** An origin Kiln can't read, said about the base branch while the person can still choose one. */
const originNeed = (row: ReviewRepository, detail: string): RepositoryNeed => ({ kind: "origin", text: `${row.label}${row.baseFixed ? "" : "’s base branch"}: ${detail}`, detail });

/**
 * What git says of a set-up repository's worktree: the branch it is on, or why it can't be read;
 * and where its origin can be asked, which is its checkout while the worktree is gone or unusable,
 * and nowhere once that is gone too, since neither says anything of origin.
 */
export async function readWorktree(git: GitContext, entry: Pick<RepositoryEntry, "worktreePath" | "mainCheckoutPath">): Promise<{ branch: string; from: string } | { problem: string; from?: string }> {
  const worktree = expandHome(entry.worktreePath), checkout = expandHome(entry.mainCheckoutPath);
  const on = await runGit(git, worktree, ["branch", "--show-current"]);
  if (on.exitCode === 0) return { branch: on.stdout.trim(), from: worktree };
  return { problem: `Kiln couldn’t read its worktree at ${displayPath(worktree)}: ${sentence(gitError(on))} Fix that, ${again}`, ...(existsSync(join(checkout, ".git")) ? { from: checkout } : {}) };
}

/** A repository set up already: its worktree is on the feature branch, and holds what origin's copy does. */
async function readSetUp(input: RepositoryCheckInput, row: ReviewRepository, entry: RepositoryEntry): Promise<void> {
  const { git } = input;
  const branch = input.settings.featureBranch;
  const worktree = expandHome(entry.worktreePath);
  const read = await readWorktree(git, entry);
  if ("problem" in read) row.needs.push(other(row, read.problem));
  else if (read.branch !== branch) row.needs.push(other(row, `its worktree at ${displayPath(worktree)} must be on ${branch}. Switch it to that branch, ${again}`));
  if (read.from === undefined) return;
  const [local, origin] = await Promise.all([localBranchCommit(git, read.from, branch), originBranches(git, read.from)]);
  if (!origin.ok) { row.needs.push(originNeed(row, `Couldn’t reach origin: ${origin.error}`)); return; }
  // Nothing can be brought into a worktree Kiln can't read.
  if ("problem" in read) return;
  const onOrigin = origin.value.branches.get(branch);
  if (local !== undefined && onOrigin !== undefined && onOrigin !== local && !await isAncestor(git, worktree, onOrigin, local)) {
    row.needs.push(other(row, `${branch} on origin has commits that its worktree doesn’t. Bring them in with git pull --no-rebase origin ${branch} in ${displayPath(worktree)}, ${again}`));
  }
}

/** A repository the build will set up: its base branch, then the branch's name, then the worktree's folder. */
async function readFound(input: RepositoryCheckInput, row: ReviewRepository, entry: RepositoryEntry | undefined, checkouts: Checkouts): Promise<void> {
  const { git, settings } = input;
  const checkout = row.mainCheckoutPath!;
  const branch = settings.featureBranch;
  // Half of what is there now is that addition's own, so nothing there is to put right.
  if (input.adding && entry?.kind === "added" && isUnsettled(entry)) {
    row.needs.push(other(row, `a session is adding it now. Wait for that to finish, ${again}`));
    return;
  }
  const refs = input.existingBranch ? await readRepositoryRefs(git, checkout) : undefined;
  const origin: OriginRead = !refs ? await originBranches(git, checkout) : refs.origin ? { ok: true, value: refs.origin } : { ok: false, error: refs.originError! };
  // A clone made since a setup stopped, in the same folder or another, holds nothing of what Kiln made in the checkout that is gone, so its branch is still to cut and its base branch can be chosen.
  const moved = !!entry && comparable(expandHome(entry.mainCheckoutPath)) !== comparable(checkout);
  if (entry && (moved || entry.createdBranch !== undefined)) {
    const read = await readLocalBranch(git, checkout, branch, branchMarkOf(entry, input.mark));
    // Someone's own branch of the name is no sign that this is the checkout Kiln worked in.
    if (read.ok && (read.tip === undefined || moved && read.madeAt === undefined && read.tip !== entry.createdBranch?.commit)) {
      entry = undefined;
      row.baseFixed = false;
      // Its checkout can be changed again too, where the person said which it is (AC-LIST-04). One a folder name on the plan reaches is that folder.
      if (!moved && row.written.length && row.written.every((name) => readRepositoryName(name).kind === "path") && input.toldWhere?.(row.addressPath!, checkout)) row.located = "answer";
    }
  }
  const made = await madeCommit(input, row, entry, origin.ok);
  // With origin unread, only which worktree has the branch here is judged.
  const classified = refs && await classifyBranch(git, startRepository(row, ""), refs.origin ? refs : withoutOrigin(refs), branch, [...input.others], false);
  // On an existing branch, a worktree that has it is used where it is, so nothing goes in the workspace folder. One Kiln can't use leaves the repository needing a folder of its own.
  const adopted = classified?.kind === "worktree" || classified?.kind === "unavailable" && !classified.other && classified.unusableWorktree === undefined
    && refs!.worktrees?.slice(1).some((worktree) => worktree.branch === branch && worktree.prunable === undefined && existsSync(worktree.path)) === true;
  // Worktrees git can't list are said with the branch, once.
  const unlisted = refs?.worktreesError !== undefined && origin.ok;
  const folder = (adopted || unlisted) && made === undefined ? undefined : await readFolder(input, row, made, checkouts);
  let own = false;
  if (!origin.ok) row.needs.push(originNeed(row, `Couldn’t reach origin: ${origin.error}`));
  else {
    row.baseBranches = baseBranchChoices(origin.value);
    row.defaultBase = defaultBaseBranch(origin.value);
    if (row.baseBranch === "") row.baseBranch = row.defaultBase;
    const tip = origin.value.branches.get(row.baseBranch);
    if (!row.baseFixed && tip === undefined) {
      const detail = row.baseBranch === "" ? "Choose a base branch." : `${row.baseBranch} isn’t on origin.`;
      row.needs.push({ kind: "base", text: `${row.label}’s base branch: ${detail}`, detail });
    }
    // Still Kiln's while it is where Kiln made it and not on origin, whichever worktree has it: one git left half made or finished in the entry's own folder, or one the person opened.
    const unmoved = made !== undefined && !origin.value.branches.has(branch) && await localBranchCommit(git, checkout, branch) === made;
    const elsewhere = unmoved ? await worktreeElsewhere(input, row) : undefined;
    // On an existing branch, one Kiln cut here itself is used as on a new branch; any other, and one someone has opened in a worktree since, is read as such a start reads it.
    own = made !== undefined && (folder?.halfMade === true || unmoved && !(refs && elsewhere));
    if (elsewhere && !refs) row.needs.push(other(row, openElsewhere(checkout, elsewhere, again)));
    if (own && refs) await readCutBranch(input, row, made!, folder);
    else if (refs && !own) await readExistingBranch(input, row, refs, classified!, tip !== undefined);
    const commit = row.preview?.mergeBase ?? (own ? made : tip);
    if (commit !== undefined) row.startCommit = commit;
    // Its base branch is fixed, so only origin can settle this one.
    else if (row.baseFixed && tip === undefined) row.needs.push(other(row, `its base branch, ${row.baseBranch}, is no longer on origin. Put it back there, ${again}`));
    if (!input.existingBranch && !own) await readName(input, row, origin.value);
    const start = own ? undefined : tip;
    const unread = start === undefined ? undefined : await fetchIfMissing(git, checkout, row.baseBranch, start);
    if (unread !== undefined && !row.needs.some((need) => need.kind === "origin")) row.needs.push(originNeed(row, unread));
  }
  if (!folder?.need || adopted && !own && !folder.halfMade) return;
  // The worktree Kiln can't use may stand in that very folder. Half made, its own way out clears the folder too; where git only still lists it, the folder's says everything to do.
  const unusable = !own && classified?.kind === "unavailable" ? classified.unusableWorktree : undefined;
  if (origin.ok && unusable && isFolderAt(workspacePath(input, row), comparable(realPathOfNearestAncestor(resolve(unusable.path))))) {
    if (unusable.halfMade) return;
    const said = classified?.kind === "unavailable" ? classified.reason : undefined;
    if (folder.stale) row.needs = row.needs.filter((need) => need.detail !== said);
  }
  row.needs.push(folder.need);
}

/** Its worktree's folder in the workspace folder. */
const workspacePath = (input: RepositoryCheckInput, row: ReviewRepository): string => worktreePathFor(row.name, "named", input.settings, true);

const startRepository = (row: ReviewRepository, baseBranch: string): StartRepository => ({ name: row.name, kind: row.kind, mainCheckoutPath: row.mainCheckoutPath!, github: row.addressPath!, baseBranch });

/** The worktree that has the feature branch, other than one in the folder Kiln would use: the person's own checkout included. Worktrees git can't list are said with the folder. */
async function worktreeElsewhere(input: RepositoryCheckInput, row: ReviewRepository): Promise<WorktreeEntry | undefined> {
  const path = workspacePath(input, row);
  const read = await listWorktrees(input.git, row.mainCheckoutPath!);
  return read.ok ? read.worktrees.find((worktree) => worktree.branch === input.settings.featureBranch && !isFolderAt(path, comparable(realPathOfNearestAncestor(resolve(worktree.path))))) : undefined;
}

/** On an existing branch, the one Kiln cut here itself in a setup that stopped: where it is, and the uncommitted files of a worktree git had finished for it. */
async function readCutBranch(input: RepositoryCheckInput, row: ReviewRepository, made: string, folder: WorktreeFolder | undefined): Promise<void> {
  row.cut = { name: row.name, kind: row.kind, mainCheckoutPath: row.mainCheckoutPath!, github: row.addressPath!, baseBranch: row.baseBranch, hasBranch: true, tip: made, tipFrom: "local", qualifies: false };
  if (folder?.finished !== made) return;
  const path = workspacePath(input, row);
  const files = await uncommittedFiles(input.git, path);
  if (files === undefined) row.needs.push(unreadFilesNeed(row, path));
  row.cut.worktree = { path, adopted: true, ...(files === undefined ? {} : { uncommittedFiles: files.length }) };
}

/** The run's existing branch in one repository, read as a start from finished documents reads it. */
async function readExistingBranch(input: RepositoryCheckInput, row: ReviewRepository, refs: RepositoryRefs, classified: Classification, baseOnOrigin: boolean): Promise<void> {
  const { git, settings: { featureBranch: branch } } = input;
  // Whatever else is wrong with the branch is said beside it: choosing another base branch settles none of that.
  const isBase = branch === row.baseBranch;
  if (isBase && !row.baseFixed) {
    const detail = `${branch} is the feature branch. Choose another base branch.`;
    row.needs.push({ kind: "base", text: `${row.label}’s base branch: ${detail}`, detail });
  }
  if (classified.kind === "unavailable") {
    // The feature branch is fixed by now, so freeing its name there is the way out, never choosing another.
    const { other: prd } = classified;
    row.needs.push(other(row, prd ? `${otherPrdWarning({ feature: prd.featureName, ...(prd.phaseId === undefined ? {} : { phase: prd.phaseId }) })} Rename it in that checkout and on its origin, ${again}` : classified.failed ? `${sentence(classified.reason)} Fix that, ${again}` : classified.reason));
    return;
  }
  // The files of its worktree are said beside whatever keeps the branch from being compared.
  const unreadFiles = async (): Promise<void> => {
    if (classified.kind === "worktree" && await uncommittedFiles(git, classified.path) === undefined) row.needs.push(unreadFilesNeed(row, classified.path));
  };
  if (!baseOnOrigin || isBase && !row.baseFixed) return unreadFiles();
  const read = await readRepository({ git, branch }, startRepository(row, row.baseBranch), refs, classified);
  if (read.filesUnread) row.needs.push(unreadFilesNeed(row, read.filesUnread));
  else if (read.problem) row.needs.push(read.unread ? originNeed(row, read.problem)
    : read.unrelated ? { ...other(row, `${read.problem} ${row.baseFixed ? "Rename" : "Choose another base branch, or rename"} that branch in its checkout and on its origin, ${again}`), ...(row.baseFixed ? {} : { anotherBase: true as const }) }
    : other(row, read.failed ? `${sentence(read.problem)} Fix that, ${again}` : read.problem));
  else row.preview = read.repository;
  if (read.problem && !read.filesUnread) await unreadFiles();
}

/** Where Kiln made the branch here for this PRD: as the entry records it, or as git says for a setup not settled yet. */
async function madeCommit(input: RepositoryCheckInput, row: ReviewRepository, entry: RepositoryEntry | undefined, originRead: boolean): Promise<string | undefined> {
  const branch = input.settings.featureBranch;
  if (entry?.createdBranch?.name === branch) return entry.createdBranch.commit;
  if (!entry || !isUnsettled(entry)) return undefined;
  const local = await readLocalBranch(input.git, row.mainCheckoutPath!, branch, branchMarkOf(entry, input.mark));
  if (local.ok) return ownBranchTip(entry, branch, local);
  // With origin unread, only that is said about its branches.
  if (originRead) row.needs.push(other(row, `Kiln couldn’t read whether it had made ${branch} there: ${sentence(local.error)} Fix that, ${again}`));
  return undefined;
}

/** Whether another branch has the build's branch name in this repository. */
async function readName(input: RepositoryCheckInput, row: ReviewRepository, origin: OriginBranches): Promise<void> {
  const taken = await readBranchNameInUse({ git: input.git, checkout: row.mainCheckoutPath!, branch: input.settings.featureBranch, base: row.baseBranch, origin, others: input.others });
  if (taken === undefined) return;
  if ("unread" in taken) row.needs.push(originNeed(row, `Couldn’t reach origin: ${taken.unread}`));
  else row.needs.push({ kind: "taken", text: `Free the branch name ${taken.branch} in ${row.label}.`, taken });
}

/**
 * What is in the way at the worktree's folder. The workspace folder can't be changed by now, so
 * what holds it is what has to go. `made`: where Kiln made the branch there. `finished`: nothing
 * is in the way, since Kiln's own worktree is there already, at that commit, and the setup uses it.
 */
async function readFolder(input: RepositoryCheckInput, row: ReviewRepository, made: string | undefined, checkouts: Checkouts): Promise<WorktreeFolder> {
  return folderReading(input, row, () => readFolderContents(input, row, made, checkouts));
}

async function folderReading(input: RepositoryCheckInput, row: ReviewRepository, read: () => Promise<WorktreeFolder>): Promise<WorktreeFolder> {
  try { return await read(); }
  catch (error) {
    // A folder this computer won't let Kiln read is this row's to put right; the others are still read.
    if ((error as NodeJS.ErrnoException).code === undefined) throw error;
    return { need: unreadableNeed(row, workspacePath(input, row), error as Error) };
  }
}

type Checkouts = { name: string; mainCheckoutPath: string; label: string }[];

/** `stale`: the need is about a worktree git only still lists. */
interface WorktreeFolder { need?: RepositoryNeed; halfMade?: true; finished?: string; stale?: true }

/** Whether git only still lists a worktree: its folder is gone, or is a plain one now. Git calls a locked one nothing, so its folder is looked at. */
const isStale = (worktree: WorktreeEntry): boolean => worktree.prunable !== undefined || !existsSync(worktree.path) || worktree.locked !== undefined && !existsSync(join(worktree.path, ".git"));

/** What frees Kiln's own branch from another folder that has it open, or that git still lists for it (AC-TAKEN-03). `then`: how the sentence ends. */
export const openElsewhere = (checkout: string, worktree: WorktreeEntry, then: string): string => isStale(worktree) ? goneDetail(checkout, worktree, then)
  : `${worktree.branch} is checked out in ${displayPath(worktree.path)}. Switch that folder to another branch, ${then}`;

const goneNeed = (row: ReviewRepository, checkout: string, worktree: WorktreeEntry, inTheWay = false): RepositoryNeed => other(row, goneDetail(checkout, worktree, again, inTheWay));

/** A worktree git lists that isn't there any more. A locked one is kept until it is unlocked. `inTheWay`: what stands in its folder has to go too. */
function goneDetail(checkout: string, worktree: WorktreeEntry, then: string, inTheWay = false): string {
  const clear = `${worktree.locked === undefined ? "" : `${unlockWorktreeCommand(checkout, worktree.path)}, then `}${pruneWorktreesCommand(checkout)}, ${then}`;
  return `git still lists a worktree at ${displayPath(worktree.path)}, though that folder is ${existsSync(worktree.path) ? "no longer one" : "gone"}. ${inTheWay ? `Move or delete what is there, then clear the worktree with ${clear}` : `Clear it with ${clear}`}`;
}

const unreadFilesNeed = (row: ReviewRepository, path: string): RepositoryNeed => other(row, `Kiln couldn't read ${displayPath(path)}'s uncommitted files. Fix that, ${again}`);

const unreadableNeed = (row: ReviewRepository, path: string, error: Error): RepositoryNeed => other(row, `Kiln couldn’t read ${displayPath(path)}: ${sentence(error.message)} Fix that, ${again}`);

/** What stands where the workspace folder goes, or where a folder above it does, when that isn't a folder. */
function workspaceFolderNeed(row: ReviewRepository, folder: string): RepositoryNeed | undefined {
  const path = resolve(expandHome(folder));
  for (let at = path; ; at = dirname(at)) {
    try { if (statSync(at).isDirectory()) return undefined; }
    catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (code !== "ENOENT" && code !== "ENOTDIR") return unreadableNeed(row, at, error as Error);
      // Nothing there, so what holds it is above, unless it is a link that leads nowhere.
      if (code === "ENOTDIR" || !lstatSync(at, { throwIfNoEntry: false })) {
        // A drive that isn't there has nothing above it.
        if (dirname(at) === at) return unreadableNeed(row, at, error as Error);
        continue;
      }
    }
    return other(row, `Kiln can’t use the workspace folder ${displayPath(path)}, because ${at === path ? "that" : displayPath(at)} isn’t a folder. Move or delete it, ${again}`);
  }
}

async function readFolderContents(input: RepositoryCheckInput, row: ReviewRepository, made: string | undefined, checkouts: Checkouts): Promise<WorktreeFolder> {
  const { git } = input;
  const checkout = row.mainCheckoutPath!;
  const path = workspacePath(input, row);
  const worktrees = await listWorktrees(git, checkout);
  if (!worktrees.ok) return { need: other(row, `Kiln couldn’t list its worktrees: ${sentence(worktrees.error)} Fix that, ${again}`) };
  const at = comparable(realPathOfNearestAncestor(resolve(path)));
  const existing = worktrees.worktrees.find((worktree) => comparable(worktree.path) === at || isFolderAt(worktree.path, at));
  if (made !== undefined && existing?.locked === "initializing" && (existing.branch === undefined || existing.branch === input.settings.featureBranch)) {
    const detail = halfMadeMessage({ name: row.name, mainCheckoutPath: checkout, worktreePath: path }, again, row.label);
    return { halfMade: true, need: { kind: "other", text: detail, detail } };
  }
  if (existing && isStale(existing)) return { stale: true, need: goneNeed(row, checkout, existing, holdsSomething(path)) };
  const branch = input.settings.featureBranch;
  if (made !== undefined && existing?.branch === branch && existing.prunable === undefined && await localBranchCommit(git, checkout, branch) === made) return { finished: made };
  return readFolderItself(input, row, checkouts);
}

/** What is in the way at the worktree's folder whichever checkout the worktree comes from. */
async function readFolderItself(input: RepositoryCheckInput, row: ReviewRepository, checkouts: Checkouts): Promise<WorktreeFolder> {
  const { git, settings: { featureBranch: branch } } = input;
  const path = workspacePath(input, row);
  const shown = displayPath(path);
  const at = comparable(realPathOfNearestAncestor(resolve(path)));
  const unable = `Kiln can’t make its worktree at ${shown}, because that folder`;
  // The run works in that worktree, so nothing there can be moved, and the workspace folder is fixed. A reset leaves the worktree, which would be in the way of the next start too.
  const around = input.entries.find((entry) => entry.setupCompletedAt !== undefined && isWithin(at, comparable(realPathOfNearestAncestor(resolve(expandHome(entry.worktreePath))))));
  if (around) {
    return { need: other(row, `${unable} is inside a worktree this run already works in. Press Reset Kiln for this PRD, which keeps the branch and its commits. Then remove that worktree with ${removeWorktreeCommand(expandHome(around.mainCheckoutPath), expandHome(around.worktreePath))}, and start again on ${branch}, under A branch that exists.`) };
  }
  if (holdsSomething(path)) return { need: other(row, `${unable} already exists and isn’t empty. Move or delete it, ${again}`) };
  for (const one of checkouts) {
    const holding = await checkoutHolding(git, one.mainCheckoutPath, path);
    if (holding === "error") return { need: other(row, `Kiln couldn’t list ${one.label}’s worktrees, to see whether ${shown} is inside one. Fix that, ${again}`) };
    if (holding && isStale(holding)) return { need: goneNeed(row, one.mainCheckoutPath, holding) };
    if (holding) return { need: other(row, `${unable} is inside a checkout of ${one.label}. Move that checkout, ${again}`) };
  }
  return {};
}

/** What the record keeps of a check's list: every repository with an address, then those that keep their place meanwhile. */
export function listedRepositories(rows: readonly ReviewRepository[], kept: readonly { name: string; address: string }[]): ListedRepository[] {
  return [...rows.flatMap((row) => row.addressPath === undefined ? [] : [{ name: row.name, address: row.addressPath, written: row.written }]), ...kept.map(({ name, address }) => ({ name, address }))];
}

/**
 * The base branches to save after a check, by Kiln's name for each repository: the one each row
 * has now, and, until every name on the plan reaches a repository, those of the ones that keep
 * their place. The PRD's repository's is saved apart.
 */
export function basesAfter(rows: readonly ReviewRepository[], kept: readonly { name: string; address: string }[], chosenBase: (addressPath: string) => string | undefined): Record<string, string> {
  const bases: Record<string, string> = {};
  for (const row of rows) if (row.kind !== "prd" && row.addressPath !== undefined && row.baseBranch !== "") bases[row.name] = row.baseBranch;
  for (const { name, address } of kept) {
    const base = chosenBase(address);
    if (base !== undefined) bases[name] = base;
  }
  return bases;
}

/** The base branch saved for a repository, by its address, from what the last check listed. */
export function savedBase(listed: readonly { name: string; address: string }[] | undefined, bases: Record<string, string>, addressPath: string): string | undefined {
  const name = listed?.find((one) => sameAddressPath(one.address, addressPath))?.name;
  return (name === undefined ? undefined : bases[name]) || undefined;
}
