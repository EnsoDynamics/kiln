// What the Settings tab's Extra steps row says and does (Kiln Follow Your Run UI AC-SETTINGS-01,
// AC-KEEP-01; Kiln Optional Implementation Steps AC-STEPS-03 to 05): the three steps a phase can
// leave out, what each does, the line under one that is off, the question before deliverable review
// is skipped, and the line while phases are under way. Whether the delivery or test audit can still run is
// whether its kind is open (technical design, "The Setting", "The lines"); an audit under way that is
// the last one allowed says so, and offered new phases count their own audits from none.
//
//   offLine("testHardening", { delivery: true, test: false })
//   // "Skipped. Each phase still writes its tests, and the full suite must pass before it commits. Nothing strengthens the tests later."
//   toggled("deliverableReview", false)  // { asking: true }  (nothing saved until Skip it)

import type { Snapshot } from "../../../src/engine/snapshot.js";
import type { OptionalStep } from "../../../src/state/optional-steps.js";
import { shownLoopSettings } from "./audit-loops.js";
import { joinAnd } from "./documents-found.js";

export type StepKey = "deliverableReview" | "testHardening" | "refactorPass";
export type StepsChange = Partial<Record<StepKey, boolean>>;

/** The three steps a person can turn off, in the order a phase runs them, each with what it does (Kiln Follow Your Run UI AC-SETTINGS-01). */
export const OPTIONAL_STEPS: { id: OptionalStep; key: StepKey; name: string; what: string }[] = [
  { id: "deliverable_review", key: "deliverableReview", name: "Deliverable review", what: "A fresh reviewer checks the phase built what its criteria ask for." },
  { id: "test_hardening", key: "testHardening", name: "Test hardening", what: "Strengthens the tests until each criterion has credible evidence." },
  { id: "refactor_pass", key: "refactorPass", name: "Refactor pass", what: "Tidies the structure after the commit. Most phases need none." },
];

/** An audit's row in the plan at a limit of 0, in place of its model (AC-ZERO-03, mockup 6 E). */
export const SKIPPED_FOR_PRD = "Skipped for this PRD";

/** Whether one more of a closing audit can run after what is under way: `last` while the last one allowed is still to finish. */
export type AuditAhead = boolean | "last";
export interface AuditsAhead { delivery: AuditAhead; test: AuditAhead }

/**
 * Whether each closing audit can still run: its kind is open, or, before a snapshot carries the
 * loops, its limit shown is above 0. While new phases are offered it is about the run they start,
 * which counts its audits from none, so the limits alone decide (Kiln Follow Your Run UI AC-SETTINGS-01).
 */
export function auditsCanRun(snapshot: Pick<Snapshot, "auditLoops"> & { settingsRows?: Pick<Snapshot["settingsRows"], "newPhases"> }): AuditsAhead {
  if (snapshot.auditLoops && !snapshot.settingsRows?.newPhases) {
    const { delivery, test } = snapshot.auditLoops;
    const ahead = (kind: typeof delivery): AuditAhead => !kind.closed || (kind.underWay ? "last" : false);
    return { delivery: ahead(delivery), test: ahead(test) };
  }
  const limits = shownLoopSettings(snapshot as Snapshot);
  return { delivery: limits.deliveryLimit > 0, test: limits.testLimit > 0 };
}

/** The line under a step that is off: what is lost without it, as the audit that would make up for it stands (AC-STEPS-03). */
export function offLine(key: StepKey, canRun: AuditsAhead): string {
  if (key === "deliverableReview" && canRun.delivery === "last") return "Skipped. The delivery audit under way is the last one, so nothing checks a phase built after it against the acceptance criteria.";
  if (key === "testHardening" && canRun.test === "last") return "Skipped. The test audit under way is the last one, so nothing strengthens the tests of a phase built after it.";
  if (key === "deliverableReview") return canRun.delivery ? "Skipped. A missed criterion is first caught by the delivery audit after the last phase." : "Skipped. Nothing in this run checks the phases still to come against the acceptance criteria.";
  if (key === "testHardening") return canRun.test ? "Skipped. The test audit after the last phase finds the gaps and fixes them then." : "Skipped. Each phase still writes its tests, and the full suite must pass before it commits. Nothing strengthens the tests later.";
  return "Skipped. Nothing tidies this code later.";
}

/** The question before deliverable review is skipped (AC-STEPS-04): what it is, what is lost, and, while a delivery audit can run, the extra phase. */
export function skipQuestion(deliveryCanRun: AuditAhead): { title: string; body: string } {
  const lead = "It is the only check inside a phase that the build does what the requirements ask.";
  return {
    title: "Skip deliverable review?",
    body: deliveryCanRun === "last" ? `${lead} The delivery audit under way is the last one, so without the review nothing checks a phase built after it against the acceptance criteria.`
      : deliveryCanRun
      ? `${lead} Without it, a missed criterion is first caught by the delivery audit after the last phase, and repairing it then takes another phase.`
      : `${lead} Without it, nothing in this run checks the phases still to come against the acceptance criteria.`,
  };
}

/** The line under the steps while phases are under way, naming them (AC-STEPS-05). */
export function underWayLine(underWay: readonly string[]): string {
  return `A change applies from the next phase to start. ${underWay.length === 1 ? "Phase" : "Phases"} ${joinAnd([...underWay])} ${underWay.length === 1 ? "keeps" : "keep"} the steps ${underWay.length === 1 ? "it" : "they"} started with.`;
}

/**
 * A step pressed: what the row shows and what it saves (AC-STEPS-04). Turning Deliverable review
 * off only opens the question; any other change closes it and saves at once.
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
