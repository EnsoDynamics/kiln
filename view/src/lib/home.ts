// The home screen's words that depend on the list (Kiln Home Status and Navigation AC-TRACK-01,
// AC-GROUP-01 to 04, AC-DONE-01, AC-BRANCH-02; Kiln Requirements Stages AC-HOME-06, AC-HOME-09):
// the groups' headings, each line's track (Kiln Home Next Step AC-PATH-06, AC-PATH-08), its state and how long it has been at it or quiet,
// its branch marks, the prompt to paste into the person's own session, and the repository filters.

import type { HomeList } from "../../../src/home/home.js";
import type { BranchMark, HomeItem } from "../../../src/home/scan.js";
import { allLines, type Group } from "../../../src/home/place.js";
import type { StageKey, TrackStatus, TrackStep } from "../../../src/home/track.js";
import { ago, clockTime, elapsed } from "./time.js";

/** The prompt the panel offers (AC-HOME-06), with the shared branch's name when the scope has one; its last line is the person's to finish. */
export function bringInPrompt(list: Pick<HomeList, "scope">): string {
  const branch = list.scope.sharedBranch ?? "the shared branch";
  return `Use the Enso Method's requirements-intake skill. I have something new to build in this repository. Help me bring what I have into source-material/, commit it on ${branch}, and stop there. Kiln will take it from the PRD on.\n\nWhat I have and where it is:`;
}

/** The groups the page shows open, in order; Finished and Set aside fold shut at the end (AC-GROUP-01). */
export const OPEN_GROUPS = ["needsYou", "workingNow", "idle", "ready", "notReady"] as const satisfies readonly Group[];
export const GROUP_HEADINGS: Record<Group, string> = { needsYou: "Needs you", workingNow: "Working now", idle: "Idle", ready: "Ready to start", notReady: "Not ready yet", finished: "Finished", setAside: "Set aside" };

export const MARK_WORDS: Record<BranchMark, string> = { not_merged: "Not merged", origin_only: "On origin only", not_committed: "Not committed" };
export const KIND_WORDS = { brief: "Brief", intake: "Intake record", unfinished_intake: "Unfinished intake", planned_prd: "Planned PRD" } as const;

/** Each bar's share of the track's width, by how long its stage usually takes; Build's holds however many phases it has (AC-PATH-06). */
export const STAGE_WIDTHS: Record<StageKey, number> = { source: 0, prd: 4, design: 5, review_plan: 2.4, build: 8, audits: 3, merge: 0 };

/** A track step's status in its tip (AC-PATH-08): the step a working line is on says the line's lead, or last known while disconnected. */
export function trackStatusWords(status: TrackStatus, lead?: string, connected = true): string {
  if (!connected && status === "running_now") return "Last known: Running now";
  if (!connected && status === "waiting_for_usage") return "Last known: Waiting for usage";
  return { done: "Done", next: "Next", to_come: "To come", skipped: "Skipped", running_now: lead ?? "Running now", waiting_for_usage: "Waiting for usage", needs_you: "Needs you" }[status];
}

/**
 * A track step's accessible name, the same words as its tip (AC-PATH-08).
 *
 *   trackStepLabel({ title: "Refine the PRD", skill: "autonomous-prd-refinement", status: "next" }, "PRD")  // "PRD: Refine the PRD, autonomous-prd-refinement. Next."
 */
export function trackStepLabel(step: Pick<TrackStep, "title" | "skill" | "status" | "reason">, stage: string, lead?: string, connected = true): string {
  return `${stage}: ${step.title}${step.skill ? `, ${step.skill}` : ""}. ${trackStatusWords(step.status, lead, connected)}.${step.reason ? ` ${step.reason}` : ""}`;
}

/**
 * A working line's words (AC-GROUP-03): what the run is doing, or the usage limit it waits for and when that resets.
 * While disconnected, prefixed with "Last known:" (Kiln Run It Again AC-LIVE-01).
 *
 *   doingWords(limited, now)  // "Waiting for the 5-hour usage limit, resets 5:00 PM"
 */
export function doingWords(item: Pick<HomeItem, "state">, now: Date, connected = true): string {
  const state = item.state;
  if (!state) return "";
  const words = state.kind === "usage_limit" && state.resetsAt ? `${state.words}, resets ${clockTime(state.resetsAt, now, { afterWord: true })}` : state.words;
  return !connected && (state.kind === "working" || state.kind === "usage_limit") ? `Last known: ${words}` : words;
}

/** Under a working line's words: how long the run has been at it, waiting for usage included (AC-GROUP-03). Omitted while disconnected. */
export function atItFor(item: Pick<HomeItem, "state">, now: Date, connected = true): string | undefined {
  if (!connected) return undefined;
  const state = item.state;
  if (state?.kind !== "working" && state?.kind !== "usage_limit" || !state.since) return undefined;
  return `${elapsed(now.getTime() - Date.parse(state.since))} on this step`;
}

/** When a line's documents last changed, among its facts (Kiln Home Find Your Work AC-FACTS-01): "12 min ago", "2h 30m ago", "3 days ago", "2 months ago". */
export function lastChangedWords(iso: string, now: Date): string {
  return ago(iso, now);
}

type Finished = NonNullable<HomeItem["finished"]>;

/** A Finished line's date. */
export function mergedOn(iso: string | undefined): string | undefined {
  return iso ? new Date(iso).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" }) : undefined;
}

/**
 * Where a Finished line's build, or its plan's final cancellation, reached the shared branch, and when (AC-FIN-01, AC-FIN-02):
 * merged into it, or on it when it was committed there with no merge.
 *
 *   landedWords({ sharedBranch: "develop", landedAt, landing: { subject: "build", kind: "pull_request", … } })     // "Merged into develop Dec 8, 2026"
 *   landedWords({ sharedBranch: "develop", landedAt, landing: { subject: "build", kind: "commit", … } })           // "On develop Oct 30, 2026"
 *   landedWords({ sharedBranch: "develop", landedAt, landing: { subject: "cancellation", kind: "commit", … } })    // "Cancellation on develop Nov 12, 2026"
 */
export function landedWords(finished: Pick<Finished, "sharedBranch" | "landedAt" | "landing" | "landingChecking"> & Partial<Pick<Finished, "phases" | "cancelled">>): string {
  // While the walk that finds the landing runs, the line says so, rather than look like a build Kiln found no landing for (AC-NEXT-08).
  if (finished.landingChecking) return `Checking where it reached ${finished.sharedBranch}…`;
  // The phase plan can establish cancellation even when the Git history doesn't identify its landing.
  const cancelled = finished.landing ? finished.landing.subject === "cancellation" : finished.phases === 0 && !!finished.cancelled;
  const on = !finished.landing || finished.landing.kind === "commit";
  const words = `${on ? "On" : "Merged into"} ${finished.sharedBranch}`;
  const date = mergedOn(finished.landedAt);
  const full = cancelled ? `Cancellation ${words.charAt(0).toLowerCase()}${words.slice(1)}` : words;
  return date ? `${full} ${date}` : full;
}

/**
 * The link a Finished line gives to what brought its build to the shared branch (AC-FIN-01, AC-FIN-02): the pull request, or,
 * with none, the merge or commit by its short id. `url` is absent when Kiln can't make an address for the repository's origin.
 *
 *   landingReference({ landing: { kind: "pull_request", number: 36, url, … } })     // { words: "Pull request #36", url }
 *   landingReference({ landing: { kind: "local_merge", commit: "361d5412…", … } })  // { words: "No pull request · merge 361d5412", url }
 *   landingReference({ landing: { kind: "commit", commit: "c21e655a…", … } })       // { words: "No pull request recorded · commit c21e655a", url }
 */
export function landingReference(finished: Pick<Finished, "landing">): { words: string; url?: string } | undefined {
  const landing = finished.landing;
  if (!landing) return undefined;
  const short = landing.commit.slice(0, 8);
  const words = landing.kind === "pull_request" ? `Pull request #${landing.number}`
    : landing.kind === "local_merge" ? `No pull request · merge ${short}`
    : `No pull request recorded · ${landing.kind === "merge" ? "merge" : "commit"} ${short}`;
  return { words, ...(landing.url ? { url: landing.url } : {}) };
}

/** Where checkout names coincide, include their paths so a filter or a line identifies one checkout. */
export function repositoryLabel(names: string[], name: string, checkout: string): string {
  return names.indexOf(name) !== names.lastIndexOf(name) ? `${name} (${checkout})` : name;
}

/** Each repository with the number of lines it holds (AC-HOME-09). */
export function repositoryFilters(list: HomeList): { checkout: string; label: string; count: number }[] {
  const byCheckout = new Map<string, { name: string; count: number }>();
  for (const item of allLines(list)) {
    const filter = byCheckout.get(item.checkout);
    if (filter) filter.count++;
    else byCheckout.set(item.checkout, { name: item.repository, count: 1 });
  }
  const names = list.scope.repositories;
  return [...byCheckout].sort(([left, a], [right, b]) => names.indexOf(a.name) - names.indexOf(b.name) || left.localeCompare(right))
    .map(([checkout, { name, count }]) => ({ checkout, label: repositoryLabel(names, name, checkout), count }));
}

/**
 * The header's counts (AC-NAV-03): how many lines are under Needs you and under Working now.
 *
 *   countsText({ needsYou: 2, working: 1 })  // "2 need you · 1 working"
 *   countsText({ needsYou: 0, working: 0 })  // "Nothing needs you or is working"
 */
export function countsText(counts: { needsYou: number; working: number }): string {
  const parts = [...(counts.needsYou ? [`${counts.needsYou} ${counts.needsYou === 1 ? "needs you" : "need you"}`] : []), ...(counts.working ? [`${counts.working} working`] : [])];
  return parts.length ? parts.join(" · ") : "Nothing needs you or is working";
}

/**
 * What the top line says of the fetch (AC-FETCH-02): "Fetching origin" while one runs, otherwise
 * how long ago origin was fetched; undefined before the first fetch has finished.
 *
 *   fetchWords({ state: "idle", lastFetchedAt: fiveMinutesAgo, unreachable: [] }, now)  // "Origin fetched 5 min ago"
 */
export function fetchWords(fetch: HomeList["fetch"], now: Date, connected = true): string | undefined {
  if (fetch.state === "fetching") return connected ? "Fetching origin" : "Last known: Fetching origin";
  return fetch.lastFetchedAt ? `Origin fetched ${ago(fetch.lastFetchedAt, now)}` : undefined;
}

/** The repositories whose origin couldn't be reached (AC-FETCH-04): "Couldn't reach origin for acme-mobile". */
export function unreachableWords(fetch: HomeList["fetch"]): string | undefined {
  return fetch.state === "idle" && fetch.unreachable.length ? `Couldn't reach origin for ${fetch.unreachable.join(", ")}` : undefined;
}
