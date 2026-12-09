// The home screen's words that depend on the list (Kiln Home Status and Navigation AC-TRACK-01,
// AC-GROUP-01 to 04, AC-DONE-01, AC-BRANCH-02; Kiln Requirements Stages AC-HOME-06, AC-HOME-09):
// the groups' headings, each line's five steps, its state and how long it has been at it or quiet,
// its branch marks, the prompt to paste into the person's own session, and the repository filters.

import type { HomeList } from "../../../src/home/home.js";
import type { BranchMark, HomeItem } from "../../../src/home/scan.js";
import { allLines, STEP_NAMES, type Group, type StepName } from "../../../src/home/place.js";
import { ago, clockTime, elapsed } from "./time.js";

/** The prompt the panel offers (AC-HOME-06), with the shared branch's name when the scope has one. */
export function bringInPrompt(list: Pick<HomeList, "scope">): string {
  const branch = list.scope.sharedBranch ?? "the shared branch";
  return `Use the Enso Method. I have source material for something new to build in this repository. Help me bring it into source-material/ the way the method describes, commit it on ${branch}, and stop there. Kiln will take it from the PRD on.`;
}

/** The groups the page shows open, in order; Finished and Set aside fold shut at the end (AC-GROUP-01). */
export const OPEN_GROUPS = ["needsYou", "workingNow", "idle", "ready", "notReady"] as const satisfies readonly Group[];
export const GROUP_HEADINGS: Record<Group, string> = { needsYou: "Needs you", workingNow: "Working now", idle: "Idle", ready: "Ready to start", notReady: "Not ready yet", finished: "Finished", setAside: "Set aside" };

export const STEP_LABELS: Record<StepName, string> = { source: "Source", prd: "PRD", design: "Design", plan: "Plan", build: "Build" };
export const MARK_WORDS: Record<BranchMark, string> = { not_merged: "Not merged", origin_only: "On origin only", not_committed: "Not committed" };
export const KIND_WORDS = { brief: "Brief", intake: "Intake record", planned_prd: "Planned PRD" } as const;

/** How far a current step is drawn: one fixed share, since nothing Kiln reads says how far the work is inside a step (technical design, "Steps"). */
export const CURRENT_SHARE = 0.35;

/**
 * Each step's look and fill, in order: done steps full, the current one part-filled, later ones
 * empty; Build while current is filled by its share of phases built, never less than the fixed share.
 *
 *   trackOf(building)[4]  // { name: "build", label: "Build", state: "current", fill: 0.66 }
 */
export function trackOf(item: Pick<HomeItem, "steps" | "built">): { name: StepName; label: string; state: "done" | "current" | "empty"; fill: number }[] {
  return STEP_NAMES.map(name => {
    const state = item.steps[name];
    const share = name === "build" && item.built?.of ? Math.max(CURRENT_SHARE, item.built.done / item.built.of) : CURRENT_SHARE;
    return { name, label: STEP_LABELS[name], state, fill: state === "done" ? 1 : state === "current" ? share : 0 };
  });
}

/** The track's spoken form: "Source done, PRD done, Design on now, Plan not reached, Build not reached". */
export function trackLabel(item: Pick<HomeItem, "steps" | "built">): string {
  return trackOf(item).map(step => `${step.label} ${step.state === "done" ? "done" : step.state === "current" ? step.name === "build" && item.built ? `on now, ${item.built.done} of ${item.built.of} phases built` : "on now" : "not reached"}`).join(", ");
}

/**
 * A working line's words (AC-GROUP-03): what the run is doing, or the usage limit it waits for and when that resets.
 *
 *   doingWords(limited, now)  // "Waiting for the 5-hour usage limit, resets 5:00 PM"
 */
export function doingWords(item: Pick<HomeItem, "state">, now: Date): string {
  const state = item.state;
  if (!state) return "";
  return state.kind === "usage_limit" && state.resetsAt ? `${state.words}, resets ${clockTime(state.resetsAt, now, { afterWord: true })}` : state.words;
}

/** Under a working line's words: how long the run has been at it, waiting for usage included (AC-GROUP-03). */
export function atItFor(item: Pick<HomeItem, "state">, now: Date): string | undefined {
  const state = item.state;
  if (state?.kind !== "working" && state?.kind !== "usage_limit" || !state.since) return undefined;
  return `${elapsed(now.getTime() - Date.parse(state.since))} on this step`;
}

/** An Idle line's quiet: how long ago its documents last changed (AC-GROUP-04). */
export function quietFor(item: Pick<HomeItem, "lastChanged">, now: Date): string | undefined {
  return item.lastChanged ? `Documents changed ${ago(item.lastChanged, now)}` : undefined;
}

/** Whether a line names its repository: on a home screen over a folder, and on every Finished line (AC-DONE-01). */
export const namesRepository = (item: Pick<HomeItem, "finished">, folder: boolean): boolean => folder || !!item.finished;

/**
 * How many phases a Finished line had, or that it was built whole, a closed PRD with no phase document (AC-DONE-01).
 * Cancelled phases are counted apart from the built ones (AC-READ-01).
 *
 *   finishedPhases(11, 1)  // "11 phases built, 1 cancelled"
 *   finishedPhases(0, 2)   // "0 phases built, 2 cancelled"
 */
export const finishedPhases = (phases: number, cancelled = 0): string =>
  cancelled ? `${phases} ${phases === 1 ? "phase" : "phases"} built, ${cancelled} cancelled` : phases === 0 ? "Not split" : `${phases} ${phases === 1 ? "phase" : "phases"}`;

/** A Finished line's date. */
export function mergedOn(iso: string | undefined): string | undefined {
  return iso ? new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : undefined;
}

/** Each repository with the number of lines it holds, and the repositories with nothing found (AC-HOME-09). */
export function repositoryFilters(list: HomeList): { name: string; count: number }[] {
  const items = allLines(list);
  return list.scope.repositories.map(name => ({ name, count: items.filter(item => item.repository === name).length })).filter(one => one.count > 0);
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
export function fetchWords(fetch: HomeList["fetch"], now: Date): string | undefined {
  if (fetch.state === "fetching") return "Fetching origin";
  return fetch.lastFetchedAt ? `Origin fetched ${ago(fetch.lastFetchedAt, now)}` : undefined;
}

/** The repositories whose origin couldn't be reached (AC-FETCH-04): "Couldn't reach origin for acme-mobile". */
export function unreachableWords(fetch: HomeList["fetch"]): string | undefined {
  return fetch.state === "idle" && fetch.unreachable.length ? `Couldn't reach origin for ${fetch.unreachable.join(", ")}` : undefined;
}
