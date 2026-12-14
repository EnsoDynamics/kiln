// What the Each implementation phase runs section says and does (Kiln Optional Implementation
// Steps AC-STEPS-01 to 05, mockups 1 to 5): a phase's six steps in order, each optional step's
// sentence, the line under a step that is off, the question before deliverable review is skipped,
// and the line while a phase is under way. Whether the delivery or test audit can still run is
// whether its kind is open (technical design, "The Setting", "The lines").
//
//   offLine("testHardening", { delivery: true, test: false })
//   // "Skipped. Each phase still writes its tests, and the full suite must pass before it commits. Nothing strengthens the tests later."
//   toggled("deliverableReview", false)  // { asking: true }  (nothing saved until Skip it)

import type { Snapshot } from "../../../src/engine/snapshot.js";
import { shownLoopSettings } from "./audit-loops.js";

export type StepKey = "deliverableReview" | "testHardening" | "refactorPass";
export type StepsChange = Partial<Record<StepKey, boolean>>;

/** The six steps down the rail, in the order a phase runs them; the fourth is Test & commit (Kiln Phase Progress Steps AC-PROG-01). */
export const PHASE_STEPS: ({ name: string; fixed: true } | { name: string; fixed: false; key: StepKey; what: string })[] = [
  { name: "Build", fixed: true },
  { name: "Deliverable review", fixed: false, key: "deliverableReview", what: "A fresh reviewer checks the phase against its acceptance criteria, and the phase fixes what it finds." },
  { name: "Test hardening", fixed: false, key: "testHardening", what: "A second pass over the phase’s tests that adds missing proof and replaces weak or mocked tests." },
  { name: "Test & commit", fixed: true },
  { name: "Refactor pass", fixed: false, key: "refactorPass", what: "Tidies the code the phase touched where its structure got in the way. Most phases need none." },
  { name: "Push", fixed: true },
];

export const ALWAYS_RUNS = "Always runs";

/** An audit's row in the plan at a limit of 0, in place of its model (AC-ZERO-03, mockup 6 E). */
export const SKIPPED_FOR_PRD = "Skipped for this PRD";

/** Whether each closing audit can still run: its kind is open, or, before a snapshot carries the loops, its limit shown is above 0. */
export function auditsCanRun(snapshot: Pick<Snapshot, "auditLoops">): { delivery: boolean; test: boolean } {
  if (snapshot.auditLoops) return { delivery: !snapshot.auditLoops.delivery.closed, test: !snapshot.auditLoops.test.closed };
  const limits = shownLoopSettings(snapshot as Snapshot);
  return { delivery: limits.deliveryLimit > 0, test: limits.testLimit > 0 };
}

/** The line under a step that is off: what is lost without it, as the audit that would make up for it stands (AC-STEPS-03). */
export function offLine(key: StepKey, canRun: { delivery: boolean; test: boolean }): string {
  if (key === "deliverableReview") return canRun.delivery ? "Skipped. A missed criterion is first caught by the delivery audit after the last phase." : "Skipped. Nothing in this run checks the phases still to come against the acceptance criteria.";
  if (key === "testHardening") return canRun.test ? "Skipped. The test audit after the last phase finds the gaps and fixes them then." : "Skipped. Each phase still writes its tests, and the full suite must pass before it commits. Nothing strengthens the tests later.";
  return "Skipped. Nothing tidies this code later.";
}

/** The question before deliverable review is skipped (AC-STEPS-04): what it is, what is lost, and, while a delivery audit can run, the extra phase. */
export function skipQuestion(deliveryCanRun: boolean): { title: string; body: string } {
  const lead = "It is the only check inside a phase that the build does what the requirements ask.";
  return {
    title: "Skip deliverable review?",
    body: deliveryCanRun
      ? `${lead} Without it, a missed criterion is first caught by the delivery audit after the last phase, and repairing it then takes another phase.`
      : `${lead} Without it, nothing in this run checks the phases still to come against the acceptance criteria.`,
  };
}

/** The line under the steps while a phase is under way, naming it (AC-STEPS-05, mockup 5). */
export function underWayLine(underWay: { id: string; title: string }): string {
  return `A change applies from the next phase to start. Phase ${underWay.id} keeps the steps it started with.`;
}

/**
 * A checkbox changed: what the section shows and what it saves (AC-STEPS-04). Unticking
 * Deliverable review only opens the question; any other change closes it and saves at once.
 *
 *   toggled("deliverableReview", false)  // { asking: true }
 *   toggled("refactorPass", false)       // { asking: false, save: { refactorPass: false } }
 */
export function toggled(key: StepKey, ticked: boolean): { asking: boolean; save?: StepsChange } {
  if (key === "deliverableReview" && !ticked) return { asking: true };
  return { asking: false, save: { [key]: ticked } };
}

/** The question answered: Skip it saves deliverable review off; Keep it on saves nothing. */
export function answered(answer: "skip" | "keep"): { asking: false; save?: StepsChange } {
  return answer === "skip" ? { asking: false, save: { deliverableReview: false } } : { asking: false };
}
