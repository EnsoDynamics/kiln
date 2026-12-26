// What the requirements screens say about a stage, worked out from the snapshot (Kiln Requirements
// Stages AC-PLAN-01, AC-STAGE-03): where a stage sits in the plan, its mark and its skill line. A
// stage is never named as a phase.

import type { FeedbackView, RequirementsRow, Snapshot } from "../../../src/engine/snapshot.js";

/** The plan's stages in order, without the Build row. */
export function stageRows(snapshot: Snapshot): RequirementsRow[] {
  return (snapshot.requirements?.rows ?? []).filter(row => row.key !== "build");
}

/** A stage's place in the plan. The Next stage row, which stands for whichever stage the first session finds, has no number. */
export interface StagePosition { row: RequirementsRow; number?: number; total: number; mark: string }

const nextStage = (row: RequirementsRow): boolean => row.key === "kiln:next" && (row.state !== "done" || !!row.unnumbered);

/** The stages that count: every row but Build and the Next stage row, which is counted once it is done. */
function countedRows(snapshot: Snapshot): RequirementsRow[] {
  return stageRows(snapshot).filter(row => !nextStage(row));
}

/**
 * The mark in a row's circle: its number among the counted stages, N for the Next stage row, B for Build.
 *
 *   stageMark(snapshot, refinement)  // "R2"
 */
export function stageMark(snapshot: Snapshot, row: RequirementsRow): string {
  if (row.key === "build") return "B";
  if (nextStage(row)) return "N";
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

/** "Ran", "Running" or "Will run", before the row's skill. */
export function skillVerb(row: RequirementsRow): string {
  if (row.state === "done") return "Ran";
  if (row.unconfirmed || row.interrupted || row.state === "needs_you" || row.state === "waiting") return "Started";
  if (row.state === "running") return "Running";
  return "Will run";
}

/** What became of a feedback message: worked in, read, sent or waiting (Kiln Requirements Stages AC-TALK-02). */
export function feedbackLine(message: FeedbackView): string {
  const time = (at: string) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return message.state === "applied" ? `Worked in${message.appliedAt ? ` at ${time(message.appliedAt)}` : ""}${message.appliedCommit ? `, in ${message.appliedCommit.slice(0, 7)}` : ""}`
    : message.state === "read" ? `Read by the session${message.readAt ? ` at ${time(message.readAt)}` : ""}`
    : message.state === "sent" ? "Sent to the session, not yet confirmed read"
    : "Waiting: a fresh session applies it before the next stage";
}
