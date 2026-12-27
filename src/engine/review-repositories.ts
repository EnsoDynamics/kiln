// The repositories at the final review, and while its feedback is worked in (Kiln Start the Build
// Repositories; technical design, "The Repository Check"): the rows as last read, the one check
// that runs at a time, and what the person may change in them. The engine reads, and saves what
// a check finds; this decides whose reading counts and who waits for it.

import { sameAddressPath } from "../plan/repository-names.js";
import type { ReviewedPhase } from "../requirements/stages.js";
import type { PrdRecord } from "../state/records.js";
import type { PlanRepositories } from "./plan-repositories.js";
import { lostCheckout } from "./repository-finding.js";
import { comparable, expandHome } from "./worktree-setup.js";
import { digestPreview, startPause, type PreviewRepository, type StartPause, type StartPreview } from "./start-from.js";
import type { BaseSet } from "./setting-rows.js";
import { baseIsFixed, baseSetAt, basesAfter, entryRow, finishRows, listedRepositories, questionNeed, savedBase, type RepositoryNeed, type ReviewRepository } from "./repository-check.js";

/** `waited`: the person waits for it; `background`: a connecting page's; `press`: part of a press of Start the build. */
export type CheckKind = "waited" | "background" | "press";

export interface ReviewRepositoriesHost {
  record: PrdRecord;
  /** Reads everything the check covers, and answers what takes it over; that is called only while the reading still counts. */
  read: (kind: CheckKind, signal: AbortSignal) => Promise<() => void>;
  /** A check that couldn't be made at all. */
  failed: (error: Error) => void;
  /** Kiln is stopping: nothing is taken over any more. */
  ended: () => boolean;
  save: () => void;
  changed: () => void;
}

interface Running { kind: CheckKind; abort: AbortController; done: Promise<void> }

/** Why the person can't choose a repository's base branch. */
export type ChoiceProblem =
  | { kind: "unknown" }
  | { kind: "fixed"; set: BaseSet }
  /** `asking`: Kiln asks about its checkout, so the page offers no branch either. */
  | { kind: "asking" | "unread"; reason: string }
  | { kind: "not_on_origin"; base: string };

export class ReviewRepositories {
  /** Every repository, as the last check read it; empty before the first. */
  rows: ReviewRepository[] = [];
  /** A check has read the repositories since Kiln opened; one that failed, or couldn't read the plan, hasn't. */
  finished = false;
  /** How many checks have ended, read or not, so a caller can tell whether one did. */
  count = 0;
  /** Address paths whose remembered answer Change is asking about again, lower-cased. */
  readonly changing = new Set<string>();
  /** A refused answer's message, by lower-cased address path. */
  readonly answerErrors = new Map<string, string>();
  /** The branches last read from each origin since Kiln opened, by lower-cased address path. */
  private readonly branchesRead = new Map<string, string[]>();
  private lastSeen: StartPreview | undefined;
  paused: StartPause | undefined;

  /** What the person sees of the existing branch, in each repository not set up yet: one Kiln cut itself only once it has a worktree. */
  get preview(): StartPreview | undefined { return this.previewOf(row => row.preview ?? (row.cut?.worktree ? row.cut : undefined)); }

  private previewOf(branchIn: (row: ReviewRepository) => PreviewRepository | undefined): StartPreview | undefined {
    const { start, settings } = this.host.record;
    if (start?.from !== "existing" || this.rows.length < 2) return undefined;
    const branch = settings.featureBranch;
    const repositories = this.rows.flatMap(row => branchIn(row) ?? []);
    const qualifying = repositories.filter(one => one.qualifies);
    const preview = {
      from: "existing" as const, branch, bringUpToDate: start.bringUpToDate, repositories, closedCount: 0,
      ...(qualifying.length ? { catchUp: { repositories: qualifying.map(one => ({ name: one.name, branch, base: one.baseBranch, behind: one.behind! })) } } : {}),
    };
    return { ...preview, previewId: digestPreview(preview) };
  }

  /** Compares only repositories still to set up that the person has already seen. One this check couldn't read stays as it was last seen, also while its name reaches nothing. */
  private remember(kind: CheckKind): void {
    if (kind === "background") return;
    const now = this.previewOf(row => row.preview ?? row.cut);
    const previous = this.lastSeen;
    const stillToSetUp = (address: string) => {
      const row = this.at(address);
      return row ? !row.setUp : this.host.record.requirements?.repositories?.some(one => sameAddressPath(one.address, address)) === true;
    };
    const unread = previous?.repositories.filter(old => !now?.repositories.some(one => sameAddressPath(one.github, old.github)) && stillToSetUp(old.github)) ?? [];
    this.lastSeen = now && { ...now, repositories: [...now.repositories, ...unread] };
    if (kind !== "press" || !previous || !now || this.needs.length) return;
    const repositories = now.repositories.map(one => {
      const before = previous.repositories.find(old => sameAddressPath(old.github, one.github));
      return before ? { ...before, name: one.name } : one;
    });
    this.paused = startPause({ ...now, repositories }, now, name => this.rows.find(row => row.name === name)!.label, true);
  }

  private running: Running | undefined;

  constructor(private readonly host: ReviewRepositoriesHost) {}

  get busy(): boolean { return this.running !== undefined; }
  /** A check the person waits for is running. */
  get waiting(): boolean { return this.running?.kind === "waited"; }

  get needs(): { row: ReviewRepository; need: RepositoryNeed }[] { return this.rows.flatMap((row) => row.needs.map((need) => ({ row, need }))); }

  /**
   * Runs a check, and ends once the check that counts has finished: a newer one replaces one
   * still running, and whoever waited for the old one waits for the newer. One in the background
   * replaces nothing, and nothing replaces a press's own.
   */
  async check(kind: CheckKind): Promise<void> {
    const running = this.running;
    if (running && (kind === "background" || running.kind === "press")) return kind === "background" ? undefined : this.settled();
    running?.abort.abort();
    if (kind !== "background") this.paused = undefined;
    const abort = new AbortController();
    const run: Running = { kind, abort, done: Promise.resolve() };
    this.running = run;
    run.done = this.run(run);
    this.host.changed();
    await this.settled();
  }

  /**
   * Reads the repositories again after a change of Kiln's own, such as a session's addition: in
   * place of a check still running, whose reading may be from before it, or in the background, so
   * it never hides a change from the next press.
   */
  async recheck(): Promise<void> {
    const kind = this.running?.kind ?? "background";
    if (kind === "press") return;
    this.running?.abort.abort();
    this.running = undefined;
    await this.check(kind);
  }

  private async run(run: Running): Promise<void> {
    let take: () => void;
    // The reading starts a turn later, so whoever asked for it has said what else changed.
    await Promise.resolve();
    try { take = await this.host.read(run.kind, run.abort.signal); }
    catch (error) { take = () => this.host.failed(error as Error); }
    if (this.running !== run) return;
    this.running = undefined;
    if (this.host.ended()) return;
    this.count++;
    // What it found may not be saved: nobody waits for a check that starts by itself, so the review says so.
    try { take(); this.remember(run.kind); } catch (error) { this.host.failed(error as Error); }
    this.host.changed();
  }

  /** Ends once no check is running. */
  async settled(): Promise<void> { while (this.running) await this.running.done; }

  /** Ends once a check has read the repositories since Kiln opened, or tried to: one starts when none is running. */
  async read(): Promise<void> {
    if (this.finished) return;
    if (this.running) await this.settled();
    else await this.check("waited");
  }

  /** Puts every row being changed back to its remembered answer, as asking afresh does. */
  askAfresh(): void { this.changing.clear(); this.answerErrors.clear(); }

  /** The base branch saved for a repository, by its address. */
  readonly chosenBase = (addressPath: string): string | undefined => savedBase(this.host.record.requirements?.repositories, this.host.record.settings.bases, addressPath);

  /**
   * Takes a check's rows over: what the record keeps of them is saved, and a base branch follows
   * its repository to whatever name it has now. A repository that left the plan is forgotten once
   * every name on it was reached; until then `kept` holds those that may be back. `phases` are
   * the ones the names were read from, or nothing when the record holds none to read.
   */
  take(rows: ReviewRepository[], kept: PlanRepositories["kept"], phases: readonly ReviewedPhase[] | undefined): void {
    for (const row of rows) {
      if (row.addressPath === undefined) continue;
      const key = row.addressPath.toLowerCase();
      const read = this.branchesRead.get(key);
      if (row.baseBranches) this.branchesRead.set(key, row.baseBranches);
      else if (read && !row.setUp) row.baseBranches = read;
      const error = this.answerErrors.get(key);
      if (row.question && error !== undefined) row.question.fieldError = error;
    }
    this.rows = rows;
    this.finished = true;
    const { record } = this.host;
    const { requirements, settings } = record;
    if (!requirements) return;
    const moved = this.followCheckouts(rows);
    // A session may have begun adding one after this check read it.
    for (const { addressPath, baseFixed } of rows) if (addressPath !== undefined && !baseFixed && record.repositories.some((one) => sameAddressPath(one.github, addressPath) && baseIsFixed(one))) this.showAddition(addressPath);
    const saved = () => JSON.stringify([requirements.repositories, requirements.reviewedPhases, settings.bases, requirements.finalBuildRefusal]);
    const before = saved();
    if (rows.length + kept.length > 1) {
      const bases = basesAfter(rows, kept, this.chosenBase);
      requirements.repositories = listedRepositories(rows, kept);
      if (phases) requirements.reviewedPhases = reviewedPhases(phases);
      settings.bases = bases;
    } else if (requirements.repositories || requirements.reviewedPhases) {
      delete requirements.repositories;
      delete requirements.reviewedPhases;
      settings.bases = {};
    }
    // What feedback's build waited for is settled by the first check that finds nothing.
    if (requirements.finalBuildNeeds && !this.needs.length) { delete requirements.finalBuildNeeds; delete requirements.finalBuildRefusal; }
    if (moved || saved() !== before) this.host.save();
  }

  /** Where a setup that stopped left something in a checkout found again elsewhere, its entry follows it there; a new clone holds nothing of it, so the entry goes. */
  private followCheckouts(rows: readonly ReviewRepository[]): boolean {
    const { record } = this.host;
    let moved = false;
    for (const { addressPath, mainCheckoutPath, setUp, baseFixed } of rows) {
      if (setUp || addressPath === undefined || mainCheckoutPath === undefined) continue;
      const entry = record.repositories.find((one) => one.setupCompletedAt === undefined && sameAddressPath(one.github, addressPath));
      const elsewhere = !!entry && lostCheckout(entry) && comparable(expandHome(entry.mainCheckoutPath)) !== comparable(mainCheckoutPath);
      if (!entry || !elsewhere && (baseFixed || entry.createdBranch === undefined)) continue;
      if (baseFixed) entry.mainCheckoutPath = mainCheckoutPath;
      else record.repositories = record.repositories.filter((one) => one !== entry);
      moved = true;
    }
    return moved;
  }

  /** The row of a repository, by its address. */
  at(addressPath: string): ReviewRepository | undefined { return this.rows.find((row) => row.addressPath !== undefined && sameAddressPath(row.addressPath, addressPath)); }

  /** Why a base branch can't be chosen for the repository Kiln calls `name`, judged on what was last read; undefined when it can. */
  choiceProblem(name: string, base: string): ChoiceProblem | undefined {
    const row = this.rows.find((one) => one.name === name);
    if (row?.addressPath === undefined) return this.finished ? { kind: "unknown" } : { kind: "unread", reason: "Kiln hasn’t read its branches yet." };
    if (row.baseFixed) return { kind: "fixed", set: baseSetAt(row) };
    if (row.question) return { kind: "asking", reason: questionNeed(row.question).text };
    if (row.baseBranches && !row.baseBranches.length) return { kind: "unread", reason: "Its origin has no branches." };
    if (!row.baseBranches) return { kind: "unread", reason: row.needs.find((need) => need.kind === "origin")?.detail ?? row.needs[0]?.text ?? "Kiln hasn’t read its branches yet." };
    return row.baseBranches.includes(base) ? undefined : { kind: "not_on_origin", base };
  }

  /** Closes what a setup that stopped has fixed, until the check after it has read the repositories. What Kiln itself changed there is no change to pause on. */
  showSetUp(): void {
    const { repositories, branchCatchUps } = this.host.record;
    const changed = (one: PreviewRepository) => branchCatchUps?.some(row => row.repository === one.name) || repositories.some(entry => sameAddressPath(entry.github, one.github) && baseIsFixed(entry));
    if (this.lastSeen) this.lastSeen = { ...this.lastSeen, repositories: this.lastSeen.repositories.filter(one => !changed(one)) };
    for (const row of this.rows) {
      const entry = row.addressPath === undefined ? undefined : this.host.record.repositories.find((one) => sameAddressPath(one.github, row.addressPath!));
      if (!entry || !baseIsFixed(entry)) continue;
      row.baseFixed = true;
      row.setUp = entry.setupCompletedAt !== undefined;
    }
  }

  /**
   * Shows what a session's addition has fixed in one repository, or left open after all, until a
   * check has read it. Set up, it is listed even when the plan doesn't name it (AC-LIST-03).
   */
  showAddition(addressPath: string): void {
    const entry = this.host.record.repositories.find((one) => sameAddressPath(one.github, addressPath));
    const setUp = entry?.setupCompletedAt !== undefined;
    const row = this.at(addressPath);
    if (!row) {
      if (entry && setUp && this.rows.length) this.rows = finishRows([...this.rows, { ...entryRow(entry), unread: true }]);
      return;
    }
    if (!entry || !baseIsFixed(entry)) { row.baseFixed = false; return; }
    const { kind, baseSet, baseBranch, mainCheckoutPath } = entryRow(entry);
    delete row.baseSet;
    Object.assign(row, { kind, baseBranch, mainCheckoutPath, setUp, baseFixed: true, ...(baseSet && { baseSet }) });
    if (!setUp) return;
    for (const of of ["question", "preview", "cut", "located"] as const) delete row[of];
    row.needs = [];
    row.unread = true;
  }

  /** Shows a base branch just chosen, until the check after it has judged it. */
  showChoice(bases: Record<string, string>): void {
    for (const row of this.rows) {
      const base = bases[row.name];
      if (base === undefined) continue;
      row.baseBranch = base;
      row.needs = row.needs.filter((need) => need.kind !== "base");
    }
  }

  /** Shows an answer just accepted, until the check after it has read the checkout. */
  showAnswer(row: ReviewRepository, folder: string): void {
    delete row.question;
    row.mainCheckoutPath = folder;
    row.located = "answer";
    row.needs = [];
    // Nothing has read it yet, so the card doesn't count it as ready if the check that follows fails.
    row.unread = true;
  }
}

/** What the record keeps of the phases a list was read from. */
export const reviewedPhases = (phases: readonly ReviewedPhase[]): ReviewedPhase[] => phases.map(({ id, fileName, repositories, splitInto }) => ({ id, fileName, repositories, ...(splitInto ? { splitInto } : {}) }));

/**
 * What the card says when feedback was to go on to the build and a repository needs something
 * (AC-PLAN-02): the first need, a newly named repository's before any other's. `namesBefore`: the
 * names the plan wrote before it, which is all there is to know a folder that isn't there by.
 *
 *   feedbackWaits(rows, [{ name: "acme-shop", address: "acme/acme-shop" }])
 *   // "Your feedback is in, and the plan now changes loyalty-api too. Kiln needs to know where it is first."
 */
export function feedbackWaits(rows: readonly ReviewRepository[], listedBefore: readonly { address: string }[] | undefined, namesBefore?: readonly string[]): string {
  const needing = rows.filter((row) => row.needs.length);
  const isNew = ({ addressPath, written }: ReviewRepository) => addressPath === undefined ? namesBefore !== undefined && !written.some((name) => namesBefore.includes(name))
    : listedBefore !== undefined && !listedBefore.some((one) => sameAddressPath(one.address, addressPath));
  const added = needing.find(isNew);
  const row = added ?? needing[0]!;
  const need = row.needs[0]!;
  const [it, its] = added ? ["it", "its"] : [row.label, `${row.label}’s`];
  const needed = need.kind === "where" ? `to know where ${it} is`
    : need.kind === "which" ? `to know which checkout of ${it} to use`
    : need.kind === "origin" ? `to reach ${its} origin`
    : need.kind === "base" ? `${its} base branch`
    : need.kind === "taken" ? `the branch name ${need.taken!.branch} free in ${it}`
    : `${its} problem fixed`;
  return `Your feedback is in${added ? `, and the plan now changes ${row.label} too` : ""}. Kiln needs ${needed} first.`;
}
