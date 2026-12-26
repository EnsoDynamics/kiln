// The merge's own part of its card (Kiln Follow Your Run UI AC-MERGE-01 to AC-MERGE-03; technical
// design, "The Merge"): what waits, is merging or was merged, what a press would do, and what GitHub
// says of each pull request. Worked out from the published snapshot alone. Pure: no clock, no files.

import type { PullRequestReading } from "./delivery-reading.js";
import { checksWords, type GithubCheck, type GithubFacts } from "./github-facts.js";
import { offerHeading, offersContinue } from "./new-phases-wording.js";
import { listed } from "./parallel-view.js";
import { mergesByItself, pullNumbers, pullRequestsWait, pullsInOrder, samePull, unconfirmedPull, waitingPulls } from "./run-state.js";
import type { Snapshot } from "./snapshot.js";

type Reading = Omit<PullRequestReading, "headSha">;

/** When a fact was last read, and when GitHub last didn't answer for it. */
export interface GithubRead { at?: string; failedAt?: string; problem?: string }

/** One line of what GitHub says. The page and `kiln status` write `at` in their own time format after `line`. */
export interface GithubRow {
  key: "current" | "checks" | "merged" | "closed";
  /** Ticked. */
  done: boolean;
  /** Why it isn't ticked, when that isn't only that it hasn't happened yet: it blocks the merge, or GitHub is still running it. */
  mark?: "problem" | "running";
  title: string;
  line?: string;
  /** When it merged. */
  at?: string;
  /** What follows the time: the merge's short commit. */
  after?: string;
  checks?: GithubCheck[];
  /** Set when this one fact couldn't be read last time, though the pull request could. */
  read?: GithubRead;
}

export interface MergePullView {
  repository: string;
  number: number;
  url: string;
  /** "Before #118 merges", "Before acme-shop #118 merges", "acme-payments #42" once merged beside others or closed. */
  heading: string;
  read: GithubRead;
  rows: GithubRow[];
}

export interface MergeCardView {
  stage: "waiting" | "merging" | "merged";
  /** The pull requests in the order they merge; none when the run completed without one. */
  pulls: MergePullView[];
  /** What the merge would do, or why it isn't offered. */
  sentence?: string;
  /** **Merge with Claude**, when it is offered. */
  press?: { label: string; available: boolean; reason?: string };
  /** Why Kiln didn't merge by itself, with Merge automatically chosen. */
  held?: string;
  /** Kiln started the merge by itself, at this time. */
  startedByKiln?: string;
  /** Kiln merged by itself when the build finished. */
  mergedByKiln?: string;
  /** **Check now** is offered, for a person who merged it themselves. */
  checkNow?: true;
  summary?: string;
  /** With no pull request: a line for each branch that was merged already, or why none is confirmed. */
  lines?: string[];
  /** Nothing is left for Kiln to do. */
  nothingLeft?: string;
}

/** What the card itself says of the merge: `workCards` puts the rest around it. */
export interface MergeCardFacts { title: string; eyebrow: string; merge: MergeCardView; waitingSince?: string }

const failed = (github: GithubFacts | undefined, of: "state" | "behind" | "checks"): GithubRead => github?.failure?.of.includes(of) ? { failedAt: github.failure.at, problem: github.failure.problem } : {};

/** The one fact that couldn't be read, when the pull request itself could; otherwise the pull request's own line says it once. */
const failedAlone = (github: GithubFacts | undefined, of: "behind" | "checks"): GithubRead => failed(github, "state").failedAt ? {} : failed(github, of);

/** Up to date with the base branch, or how far behind it and whether it conflicts. */
function currentRow(base: string, github: GithubFacts | undefined, conflicts: boolean | undefined): GithubRow {
  const behind = github?.behind?.commits;
  const commits = behind ? `${behind} ${behind === 1 ? "commit" : "commits"} behind` : undefined;
  const line = conflicts ? commits ? `${commits}, and it conflicts with ${base}` : `It conflicts with ${base}`
    : commits ? `${commits}${conflicts === false ? ", no conflicts" : ""}` : conflicts === false ? "No conflicts" : undefined;
  const read = failedAlone(github, "behind");
  return { key: "current", done: behind === 0 && !conflicts, ...(conflicts ? { mark: "problem" as const } : {}), title: `Up to date with ${base}`, line: line ?? (behind === 0 ? "Nothing to bring in" : failed(github, "behind").failedAt ? "Kiln couldn’t read this" : "Not read yet"),
    ...(read.failedAt ? { read: { ...(github?.behind ? { at: github.behind.readAt } : {}), ...read } } : {}) };
}

/** The checks on its last push; nothing for a pull request without any. */
function checksRow(github: GithubFacts | undefined, merged: boolean): GithubRow | undefined {
  const { checks } = github ?? {};
  const read = failedAlone(github, "checks");
  if (!checks?.rows.length && !failed(github, "checks").failedAt) return undefined;
  const rows = checks?.rows ?? [];
  return { key: "checks", done: rows.length > 0 && rows.every(row => row.state === "passed"),
    ...(rows.some(row => row.state === "failed") ? { mark: "problem" as const } : rows.some(row => row.state === "running") ? { mark: "running" as const } : {}), title: "Checks on GitHub",
    line: rows.length ? merged ? checksWords(rows).replace(/ running$/, " still running when Kiln last read it") : checksWords(rows) : "Kiln couldn’t read them",
    ...(rows.length ? { checks: rows } : {}), ...(read.failedAt ? { read: { ...(checks ? { at: checks.readAt } : {}), ...read } } : {}) };
}

/**
 * What GitHub says of one pull request, as its card and `kiln status` show it.
 *
 *   githubRows({ base: "develop" }, { state: "open", github: { behind: { commits: 3, … }, conflicts: false, … } })
 *   // [{ key: "current", done: false, title: "Up to date with develop", line: "3 commits behind, no conflicts" }, { key: "merged", done: false, title: "Merged", line: "Not yet" }]
 */
export function githubRows(pull: { base: string }, reading: Pick<Reading, "state" | "mergedAt" | "mergeCommit" | "github" | "conflicts"> | undefined): GithubRow[] {
  const { github } = reading ?? {};
  if (reading?.state === "closed") return [{ key: "closed", done: false, title: "Closed on GitHub without merging" }];
  const checks = checksRow(github, reading?.state === "merged");
  if (reading?.state === "merged") {
    return [
      // One merged before Kiln read these has only its merged line.
      ...(github ? [{ key: "current" as const, done: true, title: `No conflicts with ${pull.base}` }] : []),
      ...(checks ? [checks] : []),
      { key: "merged", done: true, title: "Merged", line: `Merged into ${pull.base}`, ...(reading.mergedAt ? { at: reading.mergedAt } : {}), ...(reading.mergeCommit ? { after: reading.mergeCommit.slice(0, 7) } : {}) },
    ];
  }
  return [currentRow(pull.base, github, github?.conflicts ?? reading?.conflicts), ...(checks ? [checks] : []), { key: "merged", done: false, title: "Merged", line: "Not yet" }];
}

/** When a pull request was last read, and when GitHub last didn't answer. */
export function githubRead(reading: Reading | undefined, readError?: { at: string; problem: string; pullRequests?: { repository: string; number: number }[] }): GithubRead {
  // A failed reading at one of today's occasions is the whole reading's; a timed one is kept with the pull request's own facts.
  const own = failed(reading?.github, "state");
  const failure = own.failedAt ? own : readError && (!reading || Date.parse(readError.at) > Date.parse(reading.readAt)) && (!readError.pullRequests || !reading || readError.pullRequests.some(samePull(reading))) ? { failedAt: readError.at, problem: readError.problem } : {};
  return { ...(reading ? { at: reading.readAt } : {}), ...failure };
}

function pullViews(snapshot: Snapshot): MergePullView[] {
  const pulls = pullsInOrder(snapshot);
  return pulls.map(({ pull, reading }) => {
    const name = `${pulls.length > 1 ? `${pull.label ?? pull.repository} ` : ""}#${pull.number}`;
    const merged = reading?.state === "merged";
    return { repository: pull.repository, number: pull.number, url: pull.url, heading: reading?.state === "closed" ? name : merged ? pulls.length > 1 ? name : `Before ${name} merged` : `Before ${name} merges`,
      read: githubRead(reading, snapshot.afterDelivery?.readError), rows: githubRows(pull, reading) };
  });
}

/** What pressing Merge does, in one sentence or two (AC-MERGE-01). */
function mergeSentence(snapshot: Snapshot, agent: string): string {
  const pulls = pullsInOrder(snapshot);
  const open = pulls.filter(one => one.reading?.state !== "merged");
  const merged = pulls.filter(one => one.reading?.state === "merged").map(one => one.pull.number);
  const audited = (snapshot.activities ?? []).some(row => (row.kind === "delivery_audit" || row.kind === "test_audit") && row.state === "done");
  const done = merged.length ? `${pullNumbers(merged)} ${merged.length > 1 ? "are" : "is"} already merged.` : `Every phase${audited ? " and audit" : ""} is done.`;
  if (open.length < 2) return `${done} ${agent} brings ${open[0]?.pull.base ?? "the base branch"} in, runs the tests, waits for the checks on GitHub and merges, which may start a deployment.`;
  const bases = [...new Set(open.map(one => one.pull.base))];
  const order = open.every(one => one.reading?.order) ? ` in this order, ${open.map(one => `#${one.pull.number}`).join(", then ")}` : ", following any order their descriptions state";
  return `${done} For each pull request${order}, ${agent} brings ${bases.length === 1 ? bases[0] : "its base branch"} in, runs the tests, waits for the checks on GitHub and merges, which may start a deployment. If one can’t be merged, it stops there and leaves the rest open.`;
}

function heldLine(snapshot: Snapshot): string | undefined {
  const auto = snapshot.afterDelivery?.autoMerge;
  if (auto?.outcome === "held") return "Merge automatically is on, but the last audit reported a critical finding, so Kiln waits for you. Read it below, then merge when you’re satisfied.";
  if (auto?.outcome === "refused") return `Merge automatically is on, but Kiln couldn’t start the merge session: ${auto.reason ?? "it gave no reason."}`;
  return undefined;
}

/** Nothing is left once everything is merged, unless new phases are offered or still being made ready; the offer that started this run leaves nothing. */
function leftOver(snapshot: Snapshot, several: boolean): Pick<MergeCardView, "nothingLeft"> {
  const { check, acceptance } = snapshot.continuation ?? {};
  const found = check?.result ?? check?.earlierResult;
  if (acceptance?.state === "preparing" || acceptance?.state === "blocked" || snapshot.afterDelivery?.planPush && snapshot.afterDelivery.planPush.state !== "done") return {};
  const kept = several ? "worktrees stay until you remove them." : "worktree stays until you remove it.";
  if (found && offersContinue(found)) return { nothingLeft: `${offerHeading(found)}. Continue is under ${snapshot.pullRequests?.length ? `the pull request${several ? "s" : ""}` : "this card"}. The ${kept}` };
  return { nothingLeft: `Nothing is left for Kiln to do on this PRD. Exit Kiln at the top of the page stops it; the ${kept}` };
}

/** With no pull request: the branches that were merged already, or that none is confirmed (AC-WAIVE-01). */
function withoutPull(snapshot: Snapshot): MergeCardFacts {
  if (unconfirmedPull(snapshot)) return { eyebrow: "merge · finished", title: "Finished without a confirmed pull request", merge: { stage: "merged", pulls: [], lines: ["Kiln couldn’t confirm a pull request for this work, and you went on without one. Look on GitHub for whether one is open, and merge it there yourself."] } };
  const branches = snapshot.mergedBranches ?? [];
  const bases = [...new Set(branches.map(branch => branch.base))];
  const label = (repository: string) => snapshot.repositories.find(row => row.name === repository)?.label ?? repository;
  return { eyebrow: "merge · finished", title: `The work is already merged${bases.length === 1 ? ` into ${bases[0]}` : ""}`,
    merge: { stage: "merged", pulls: [], ...(branches.length ? { lines: branches.map(branch => `${label(branch.repository)}: ${branch.head} is already merged into ${branch.base}.`) } : {}), ...leftOver(snapshot, branches.length > 1) } };
}

/**
 * The merge's own part of a finished run's card, whatever the run's state.
 *
 *   mergeCard(waiting, "Claude")
 *   // { eyebrow: "final pull request", title: "#118 is ready to merge", waitingSince: "…", merge: { stage: "waiting", press: { label: "Merge with Claude", available: true }, … } }
 */
export function mergeCard(snapshot: Snapshot, agent: string): MergeCardFacts {
  const { afterDelivery: after } = snapshot;
  if (!snapshot.pullRequests?.length) return withoutPull(snapshot);
  const pulls = pullViews(snapshot);
  const ordered = pullsInOrder(snapshot);
  const base = ordered[0]!.pull.base;
  const activity = after?.merge;
  if (activity && activity.state !== "done" || pullRequestsWait(snapshot) && mergesByItself(snapshot)) {
    return { eyebrow: "merge", title: pulls.length > 1 ? `Merge ${pulls.map(pull => `#${pull.number}`).join(", then ")}` : `Merge #${pulls[0]!.number} into ${base}`,
      merge: { stage: "merging", pulls, ...(activity?.via === "auto" && after?.autoMerge ? { startedByKiln: after.autoMerge.at } : {}) } };
  }
  if (pullRequestsWait(snapshot)) {
    const wait = waitingPulls(snapshot);
    const names = pullNumbers(wait.numbers);
    const several = wait.numbers.length > 1;
    const offered = after?.offer.kind === "offered";
    // A refusal the offer's own line already gives isn't said twice.
    const held = wait.closed || !offered && after?.autoMerge?.reason && after.offer.line?.includes(after.autoMerge.reason) ? undefined : heldLine(snapshot);
    return { eyebrow: "final pull request", title: wait.closed ? `${names} ${several ? "were" : "was"} closed without merging` : `${names} ${several ? "are" : "is"} ready to merge`,
      ...(snapshot.feature.completedAt ? { waitingSince: snapshot.feature.completedAt } : {}),
      merge: { stage: "waiting", pulls, checkNow: true, ...(held ? { held } : {}),
        sentence: offered ? mergeSentence(snapshot, agent) : after?.offer.line ?? "Kiln has not read the pull request from GitHub yet.",
        ...(offered ? { press: { label: `Merge with ${agent}`, available: after.offer.available, ...(!after.offer.available && after.offer.reason ? { reason: after.offer.reason } : {}) } } : {}) } };
  }
  const bases = [...new Set(ordered.map(one => one.pull.base))];
  const several = pulls.length > 1;
  return { eyebrow: "merge · finished", title: `${pullNumbers(pulls.map(pull => pull.number))} ${several ? "are" : "is"} merged into ${listed(bases)}`,
    merge: { stage: "merged", pulls, ...(activity?.summary ? { summary: activity.summary } : {}), ...(activity?.via === "auto" ? { mergedByKiln: `Kiln merged ${several ? "them" : "it"} when the build finished, because Merge automatically was on.` } : {}), ...leftOver(snapshot, several) } };
}
