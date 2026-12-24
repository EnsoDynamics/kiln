// What the requirements screens say about a stage, worked out from the snapshot (Kiln Requirements
// Stages AC-PLAN-01, AC-STAGE-03; mockups 4, 6, 8, 9 and 13): where a stage sits in the plan, its
// mark, state pill, skill line and facts. A stage is never named as a phase.

import type { RequirementsRow, Snapshot } from "../../../src/engine/snapshot.js";
import { CHECKING_SESSION } from "../../../src/engine/parallel-view.js";
import { clockTime, shortDuration } from "./time.js";
import { checksWord } from "./waivers.js";

/** The plan's stages in order, without the Build row. */
export function stageRows(snapshot: Snapshot): RequirementsRow[] {
  return (snapshot.requirements?.rows ?? []).filter(row => row.key !== "build");
}

/** A stage's place in the plan. The Next stage row, which stands for whichever stage the first session finds, has no number. */
export interface StagePosition { row: RequirementsRow; number?: number; total: number; mark: string }

/** The stages that count: every row but Build and the Next stage row. */
function countedRows(snapshot: Snapshot): RequirementsRow[] {
  return stageRows(snapshot).filter(row => row.key !== "kiln:next");
}

/**
 * The mark in a row's circle: its number among the counted stages, N for the Next stage row, B for Build.
 *
 *   stageMark(snapshot, refinement)  // "R2"
 */
export function stageMark(snapshot: Snapshot, row: RequirementsRow): string {
  if (row.key === "build") return "B";
  if (row.key === "kiln:next") return "N";
  return `R${countedRows(snapshot).indexOf(row) + 1}`;
}

/**
 * Where the stage an activity key names sits in the plan.
 *
 *   stagePosition(snapshot, "req-6680a260-…")  // { row, number: 2, total: 9, mark: "R2" }
 */
export function stagePosition(snapshot: Snapshot, activityKey: string | undefined): StagePosition | undefined {
  if (!activityKey) return undefined;
  const row = stageRows(snapshot).find(one => one.activityId !== undefined && activityKey === `req-${one.activityId}`);
  if (!row) return undefined;
  const counted = countedRows(snapshot);
  const at = counted.indexOf(row);
  return { row, ...(at < 0 ? {} : { number: at + 1 }), total: counted.length, mark: stageMark(snapshot, row) };
}

/** "Requirements stage 2 of 9", or "Requirements stage" for a stage the plan doesn't number. */
export function stageOfTotal(position: StagePosition | undefined): string {
  return position?.number ? `Requirements stage ${position.number} of ${position.total}` : "Requirements stage";
}

/** "1 of 9 requirements stages done". */
export function stagesDone(snapshot: Snapshot): string {
  const rows = countedRows(snapshot);
  return `${rows.filter(row => row.state === "done").length} of ${rows.length} requirements stages done`;
}

/** "9 stages": how many the plan counts. */
export function stageCount(snapshot: Snapshot): number {
  return countedRows(snapshot).length;
}

/** The circle tone, pill tone and icon are names the PhaseCircle, Pill and Icon components take. */
export interface RowLook { circle: "done" | "implementing" | "planned" | "next" | "amber"; pill: "red" | "amber" | "amber-outline" | "green-tint" | "strong-outline" | "dashed"; icon?: "check" | "spinner" | "warning" | "clock"; spin?: boolean; text: string }

/**
 * A row's circle and state pill. The review a run waits at reads Waiting for you on its own row;
 * the Build row reads After the plan until the requirements are finished.
 */
export function rowLook(row: RequirementsRow, snapshot: Snapshot, connected = true): RowLook {
  const review = snapshot.requirements?.review;
  const state = snapshot.feature.state;
  if (row.key === "build") return state === "final_review" ? { circle: "next", pill: "strong-outline", text: "Next" } : { circle: "planned", pill: "dashed", text: "After the plan" };
  if (review && row.state === "done" && reviewRow(snapshot)?.key === row.key) return { circle: "implementing", pill: "red", text: "Waiting for you" };
  if (row.unconfirmed) return { circle: "amber", pill: "amber-outline", text: connected ? CHECKING_SESSION : `Last known: ${CHECKING_SESSION}` };
  if (row.interrupted) return { circle: "amber", pill: "amber-outline", text: "Interrupted" };
  switch (row.state) {
    case "done": return { circle: "done", pill: "green-tint", icon: "check", text: "Done" };
    case "running": return connected ? { circle: "implementing", pill: "red", icon: "spinner", spin: true, text: "Running" } : { circle: "amber", pill: "amber-outline", text: "Last known: Running" };
    case "needs_you": return { circle: "amber", pill: "amber", icon: "warning", text: "Needs you" };
    case "waiting": return connected ? { circle: "next", pill: "strong-outline", icon: "clock", text: "Waiting" } : { circle: "amber", pill: "amber-outline", text: "Last known: Waiting" };
    case "next": return { circle: "next", pill: "strong-outline", text: "Next" };
    default: return { circle: "planned", pill: "dashed", text: "Planned" };
  }
}

/** The last finished row at a review: the row whose review the run waits at. */
export function reviewRow(snapshot: Snapshot): RequirementsRow | undefined {
  if (!snapshot.requirements?.review) return undefined;
  return stageRows(snapshot).filter(row => row.state === "done").at(-1);
}

/** "Ran", "Running" or "Will run", before the row's skill; "Started" once it has begun and isn't confirmed running (Kiln Run It Again AC-LIVE-01). */
export function skillVerb(row: RequirementsRow): string {
  if (row.state === "done") return "Ran";
  if (row.unconfirmed || row.interrupted || row.state === "needs_you" || row.state === "waiting") return "Started";
  if (row.state === "running") return "Running";
  return "Will run";
}

/**
 * A row's facts beside its pill: how long a finished stage took and what it pushed, or since when
 * a running one has run.
 *
 *   rowFacts(done, now)     // "38m · pushed 7c2e4f1", or "38m · pushed 7c2e4f1 · 1 check waived"
 *   rowFacts(running, now)  // "Started 9:12 AM · 1h 40m"
 */
export function rowFacts(row: RequirementsRow, now: number): string | undefined {
  if (row.state === "done") {
    const took = row.startedAt && row.finishedAt && !row.noSession ? shortDuration(Date.parse(row.finishedAt) - Date.parse(row.startedAt)) : undefined;
    const pushed = row.pushedSha ? `pushed ${row.pushedSha.slice(0, 7)}` : undefined;
    // A stage marked complete never reads as passed (waivers AC-WAIVE-10).
    const waived = row.waivedChecks ? `${checksWord(row.waivedChecks)} waived` : undefined;
    return [took, pushed, waived].filter(Boolean).join(" · ") || undefined;
  }
  if (row.state === "running" && row.startedAt) return `Started ${clockTime(row.startedAt, new Date(now), { afterWord: true })} · ${shortDuration(Math.max(0, (row.unconfirmed ? Date.parse(row.unconfirmed.since) : now) - Date.parse(row.startedAt)))}`;
  return undefined;
}

/**
 * What the tag on a stop's review row says, or nothing for any other row. The review row is
 * Kiln's own, or the method's review entry: the row after the one the snapshot marks with the stop.
 * Once the run is past it, the row carries no tag.
 */
export function stopTag(row: RequirementsRow, rows: RequirementsRow[], waits: boolean, waitingHere = false): string | undefined {
  if (row.state === "done" && !waitingHere) return undefined;
  const at = rows.indexOf(row);
  const kind = row.addedByKiln ?? (row.key === "kiln:early" ? "early" : row.key === "kiln:final" ? "final" : at > 0 ? rows[at - 1]!.stop : undefined);
  if (!kind) return undefined;
  return kind === "final" ? "Kiln always stops here" : waits ? "Kiln waits for you here" : "Kiln carries on from here without waiting";
}
