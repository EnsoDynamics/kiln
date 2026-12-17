// Which copy of a PRD its work stands on (Kiln Pick Up Work Built by Hand, technical design
// "Choosing the Branch"; AC-PICKUP-06, AC-HAND-03). The home's line, Documents found's Start from
// and a finished run's Start from all call `lineCopy`, so the pages select the branch the line
// reads. Everything here reads refs and commits this machine has; `refsAtOrigin` corrects the refs
// for the pages, which ask origin first.

import { existsSync } from "node:fs";
import { join, posix } from "node:path";
import type { OriginBranches, GitContext } from "../engine/git-reads.js";
import { expandHome } from "../engine/worktree-setup.js";
import { isPhaseFileName } from "../plan/phase-ids.js";
import { prdClosed } from "../home/prd-facts.js";
import { PR_PHASE_KEY, type PrdRecord } from "../state/records.js";
import { branchesHolding, holdingByDirectory, type HoldingBranch, type readBranchRefs } from "./branches.js";
import { blobsAt, cached, contains, leavesAt, showAt, text } from "./commit-reads.js";

export type BranchRefs = Awaited<ReturnType<typeof readBranchRefs>>;

/**
 * One delivery of this PRD in its own repository, as a record keeps it: `commit` is what the base
 * holds once it merged, and `heads` the commits that merge delivered, which a squash or rebase merge
 * leaves out of the base's history.
 */
export interface RecordedDelivery { base: string; commit: string; heads: string[]; /** The current record's, not an archived execution's. */ current?: true }

/** A record's confirmed merges in the PRD's repository: each pull request read merged, and each branch already merged at final delivery. */
export function recordedDeliveries(record: Pick<PrdRecord, "pullRequests" | "afterDelivery" | "mergedBranches" | "repository" | "phases">, current = false): RecordedDelivery[] {
  const own = record.repository.name;
  const pushed = deliveredPush(record);
  const found: RecordedDelivery[] = [];
  for (const pull of record.pullRequests ?? []) {
    if (pull.repository !== own) continue;
    const reading = record.afterDelivery?.pullRequests.find(row => row.repository === pull.repository && row.number === pull.number);
    if (reading?.state !== "merged" || !reading.mergeCommit) continue;
    found.push({ base: pull.base, commit: reading.mergeCommit, heads: [...new Set([reading.mergedHead, pushed].filter((one): one is string => !!one))], ...(current ? { current: true as const } : {}) });
  }
  for (const row of record.mergedBranches ?? []) if (row.repository === own) found.push({ base: row.base, commit: row.baseCommit, heads: [row.featureCommit], ...(current ? { current: true as const } : {}) });
  return found;
}

/** The commit the run's pull request activity last pushed in the PRD's repository. */
const deliveredPush = (record: Pick<PrdRecord, "repository" | "phases">): string | undefined => record.phases[PR_PHASE_KEY]?.repositories[record.repository.name]?.pushedSha;

export interface LineCopyInput {
  git: GitContext;
  cwd: string;
  /** The PRD directory, from the repository's root. */
  directory: string;
  refs: BranchRefs;
  /** The repository's shared branch, when it can be told; a started run's base stands in for it otherwise. */
  shared?: string | undefined;
  /** The PRD's record, for a started run only. */
  record?: PrdRecord | undefined;
  /** This PRD's deliveries, the current record's and each archived execution's. */
  deliveries?: readonly RecordedDelivery[] | undefined;
  /** Branches another Kiln run started: they hold nothing for this PRD. */
  otherRunBranches: ReadonlySet<string>;
}

export interface LineCopy {
  /**
   * `merged`: a copy of the base with every phase closed and no later work on a branch. `run_worktree`,
   * `run_branch`: the run's own. `holding`: the newest branch holding later work. `shared`: the base's
   * copy. `first_found`: no shared branch is known, so the first branch found with the folder.
   */
  kind: "merged" | "run_worktree" | "run_branch" | "holding" | "shared" | "first_found";
  branch?: string;
  ref?: string;
  tip?: string;
  /** Every branch holding later work, newest first, those carrying phase work ahead; for a finished run, only those. */
  holding: HoldingBranch[];
  /** Every branch whose copy of the folder differs from the base's, whatever it changed. */
  held: HoldingBranch[];
  /** The commits a confirmed merge delivered: the base holds their work, whatever its history says. */
  deliveredHeads: string[];
  /** The base's copies: the local branch's tip, and origin's. */
  baseTips: string[];
  /** A finished run's work reached the base, or its branch is gone: its own branch is read only for phase work since. */
  runMerged: boolean;
  /** A finished run's delivery reached the base, whatever its branch has had since. */
  delivered: boolean;
}

/** Each copy of a branch: the local one's tip, then origin's as last fetched. */
export const tipsOf = (refs: BranchRefs, branch: string | undefined): string[] => branch ? [...new Set([refs.local.get(branch)?.tip, refs.remote.get(branch)?.tip].filter((tip): tip is string => !!tip))] : [];
/** The copy of a branch Kiln reads: the local one, else origin's. */
export const refOf = (refs: BranchRefs, branch: string) => refs.local.get(branch) ?? refs.remote.get(branch);

const heldByRefs = new WeakMap<BranchRefs, Map<string, Promise<Map<string, HoldingBranch[]>>>>();
/** `holdingByDirectory` once per reading of the refs and base: every line of a scan asks for it. */
export function heldAgainst(git: GitContext, cwd: string, base: string, refs: BranchRefs): Promise<Map<string, HoldingBranch[]>> {
  let byBase = heldByRefs.get(refs);
  if (!byBase) { byBase = new Map(); heldByRefs.set(refs, byBase); }
  const key = `${cwd}\0${base}`;
  let found = byBase.get(key);
  if (!found) { found = holdingByDirectory(git, cwd, base, new Set(), refs); byBase.set(key, found); }
  return found;
}

/**
 * Whether a commit's copy of a PRD is finished: every phase closed, or the PRD closed with no phase
 * document (AC-DONE-02).
 */
const finishedAt = async (git: GitContext, cwd: string, tip: string, directory: string): Promise<boolean> => {
  const at = await leavesAt(git, cwd, tip, directory);
  return at.phased ? at.leaves.every(leaf => leaf.closed) : prdClosed(await showAt(git, cwd, tip, `${directory}/${posix.basename(directory)}-prd.md`));
};

/** The phase documents a branch's copy has that no copy of the base does, or that differ from every one: what the branch changed in the plan. */
async function changedPhaseFiles(git: GitContext, cwd: string, tip: string, directory: string, baseTips: string[]): Promise<string[]> {
  const base = await Promise.all(baseTips.map(one => blobsAt(git, cwd, one, directory)));
  return [...await blobsAt(git, cwd, tip, directory)].filter(([file, blob]) => isPhaseFileName(file) && base.every(copy => copy.get(file) !== blob)).map(([file]) => file);
}

/**
 * The phase documents that make a branch later work on a finished run (RULE-001): changed by the
 * branch's own commits, those neither copy of the base nor a delivered head holds, and differing from
 * the base's copies or missing there. A branch cut before the run's phases closed changed none of them,
 * and a copy the base itself once held is only behind it: `main` after a squash release, say.
 *
 *   await phaseWorkFiles(git, repo, tip, "docs/changes/return-labels", baseTips, deliveredHeads)  // ["phase-4-emails.md"]
 */
export async function phaseWorkFiles(git: GitContext, cwd: string, tip: string, directory: string, baseTips: string[], deliveredHeads: string[]): Promise<string[]> {
  const changed = await changedPhaseFiles(git, cwd, tip, directory, baseTips);
  if (!changed.length) return [];
  const excluded = [...baseTips, ...deliveredHeads];
  const touched = await cached(`touched\0${cwd}\0${tip}\0${excluded.join(",")}\0${directory}`, async () =>
    new Set(((await text(git, cwd, ["--literal-pathspecs", "log", "--format=", "--name-only", "--no-renames", tip, ...excluded.map(one => `^${one}`), "--", directory])) ?? "").split(/\r?\n/).filter(Boolean)));
  const own = changed.filter(file => touched.has(`${directory}/${file}`));
  if (!own.length) return [];
  const [blobs, once] = await Promise.all([blobsAt(git, cwd, tip, directory), everHeld(git, cwd, baseTips, directory)]);
  return own.filter(file => !once.has(`${directory}/${file}\0${blobs.get(file)}`));
}

/** Every version of each of the folder's files the base's history holds, as `path\0blob`. `-c` adds what a merge commit itself wrote. */
const everHeld = (git: GitContext, cwd: string, baseTips: string[], directory: string): Promise<Set<string>> => cached(`held\0${cwd}\0${baseTips.join(",")}\0${directory}`, async () => {
  const log = await text(git, cwd, ["--literal-pathspecs", "log", "--full-history", "--format=", "--raw", "-c", "--no-abbrev", "--no-renames", "-z", ...baseTips, "--", directory]) ?? "";
  // Each entry is “:<modes> <blobs> <status>”, then its path.
  const versions = new Set<string>();
  const fields = log.split("\0");
  fields.forEach((field, i) => { if (field.trimStart().startsWith(":")) for (const blob of field.match(/\b[0-9a-f]{40,64}\b/g) ?? []) versions.add(`${fields[i + 1]}\0${blob}`); });
  return versions;
});

/**
 * The copy a PRD's line reads (§Choosing the Branch).
 *
 *   await lineCopy({ git, cwd: repo, directory: "docs/changes/return-labels", refs, shared: "develop", otherRunBranches: new Set() })
 *   // { kind: "holding", branch: "feature/return-labels", ref: "refs/heads/feature/return-labels", tip: "4c1e…", holding: [{ … }], … }
 */
export async function lineCopy(input: LineCopyInput): Promise<LineCopy> {
  const { git, cwd, directory, refs, shared, record } = input;
  const base = shared ?? record?.settings.baseBranch;
  const baseTips = tipsOf(refs, base);
  const finished = record?.completedAt !== undefined;
  const inBase = async (commit: string, tips: readonly string[] = baseTips) => (await Promise.all(tips.map(tip => contains(git, cwd, tip, commit)))).some(Boolean);

  const confirmed: RecordedDelivery[] = [];
  for (const one of input.deliveries ?? []) if (one.base === base && await inBase(one.commit)) confirmed.push(one);
  // A head this machine doesn't have can't be excluded from a walk, and no branch here can be cut from it.
  const deliveredHeads: string[] = [];
  for (const head of new Set(confirmed.flatMap(one => one.heads))) if ((await text(git, cwd, ["cat-file", "-e", `${head}^{commit}`])) !== undefined) deliveredHeads.push(head);

  // When work counts as merged: either copy of the base holds the directory finished, and no branch carries phase work the base lacks (AC-DONE-02).
  let mergedCopy: string | undefined;
  for (const tip of baseTips) if (await finishedAt(git, cwd, tip, directory)) { mergedCopy = tip; break; }

  const against = base && baseTips.length ? (await heldAgainst(git, cwd, base, refs)).get(directory) ?? [] : [];
  const candidates = against.filter(one => !input.otherRunBranches.has(one.name));
  // The run's own branch holds its PRD whatever it is named: a `prd/` branch named for another folder holds nothing for any other line (AC-FACTS-01).
  const ownName = record?.settings.featureBranch;
  if (ownName?.startsWith("prd/") && ownName !== `prd/${posix.basename(directory)}` && baseTips.length && !candidates.some(one => one.name === ownName)) {
    candidates.push(...await branchesHolding(git, cwd, directory, base!, input.otherRunBranches, refs, { only: new Set([ownName]), own: ownName }));
    candidates.sort((a, b) => b.date - a.date);
  }
  // A branch whose every commit a confirmed merge delivered holds nothing, and one cut from it holds only what it added since.
  const held = !deliveredHeads.length || !candidates.length ? candidates
    : await branchesHolding(git, cwd, directory, base!, input.otherRunBranches, refs, { only: new Set(candidates.map(one => one.name)), delivered: deliveredHeads, ...(ownName ? { own: ownName } : {}) });
  const phaseWork: HoldingBranch[] = [];
  for (const branch of held) {
    const files = finished ? await phaseWorkFiles(git, cwd, branch.tip, directory, baseTips, deliveredHeads) : await changedPhaseFiles(git, cwd, branch.tip, directory, baseTips);
    if (files.length) phaseWork.push(branch);
  }
  const holding = finished ? phaseWork : [...phaseWork, ...held.filter(one => !phaseWork.includes(one))];

  // The run's own branch. Once its work reached the base, its branch is read only for a phase document changed there since: a finished run
  // whose branch the base already holds reads the base's copy, so a phase added there shows as unbuilt rather than hidden behind the run's older copy.
  const own = record && refOf(refs, record.settings.featureBranch);
  let runMerged = finished && !own;
  const pushed = finished ? deliveredPush(record) : undefined;
  const delivered = confirmed.some(one => one.current) || !!pushed && await inBase(pushed);
  if (finished && own && record.settings.featureBranch !== base) {
    runMerged = await inBase(own.tip, [...baseTips, ...deliveredHeads])
      || delivered && !phaseWork.some(one => one.name === own.name);
  }
  const common = { holding, held, deliveredHeads, baseTips, runMerged, delivered };
  const at = (kind: LineCopy["kind"], one: { name: string; ref: string; tip: string }): LineCopy => ({ kind, branch: one.name, ref: one.ref, tip: one.tip, ...common });
  const baseRef = (tip: string | undefined) => [refs.local.get(base ?? ""), refs.remote.get(base ?? "")].find(one => one && one.tip === tip);

  if (base && mergedCopy && phaseWork.length === 0) return at("merged", baseRef(mergedCopy)!);
  const saved = record && !finished ? record.repositories.find(entry => entry.kind === "prd")?.worktreePath ?? record.settings.worktreePath : undefined;
  if (saved && existsSync(join(expandHome(saved), directory))) return { kind: "run_worktree", branch: record!.settings.featureBranch, ...(own ? { ref: own.ref, tip: own.tip } : {}), ...common };
  if (own && !(finished && runMerged)) return at("run_branch", own);
  if (holding[0]) return at("holding", holding[0]);
  // With no shared branch known, the first branch found with the folder stands in, except for a finished run, whose base is recorded.
  if (!shared && !(finished && baseTips.length)) {
    for (const ref of [...refs.local.values(), ...refs.remote.values()]) {
      if (!input.otherRunBranches.has(ref.name) && (await blobsAt(git, cwd, ref.tip, directory)).size) return at("first_found", ref);
    }
  }
  // A folder only origin's copy of the base holds, the local one being behind, is read there, a started run's included once its branch and worktree are gone (AC-FACTS-01).
  const [local, remote] = [refs.local.get(base ?? ""), refs.remote.get(base ?? "")];
  const behind = !!local && !!remote && !(await blobsAt(git, cwd, local.tip, directory)).size && (await blobsAt(git, cwd, remote.tip, directory)).size > 0;
  const onBase = behind ? remote : local ?? remote;
  return onBase ? at("shared", onBase) : { kind: "shared", ...(base ? { branch: base } : {}), ...common };
}

/**
 * The refs as the next fetch would leave them, for the pages that ask origin (§Choosing the Branch,
 * "When origin has moved"): origin's branches it no longer has are left out, and the base's copy there
 * is the tip just read, which the caller has fetched.
 */
export function refsAtOrigin(refs: BranchRefs, origin: OriginBranches, base: string | undefined): BranchRefs {
  const remote = new Map([...refs.remote].filter(([name]) => origin.branches.has(name)));
  const tip = base ? origin.branches.get(base) : undefined;
  if (base && tip) remote.set(base, { name: base, ref: `refs/remotes/origin/${base}`, tip, date: refs.remote.get(base)?.date ?? 0 });
  return { local: refs.local, remote };
}

/**
 * The repository's shared branch, read without a fetch (Kiln Home Status and Navigation, "The shared
 * branch, read without a fetch"): `develop` when origin has it as last fetched, else the branch
 * origin's HEAD points to, when origin still has that branch. Undefined when neither is there. A
 * recorded run's own line reads its record, never this.
 */
export async function sharedBranchOf(git: GitContext, cwd: string, remote: ReadonlySet<string>): Promise<string | undefined> {
  if (remote.has("develop")) return "develop";
  const head = (await text(git, cwd, ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"]))?.trim();
  const name = head?.startsWith("refs/remotes/origin/") ? head.slice(20) : undefined;
  return name && remote.has(name) ? name : undefined;
}
