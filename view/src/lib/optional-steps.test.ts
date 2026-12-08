import { describe, expect, it } from "vitest";
import { auditLoopsView } from "../../../src/test-support/sample-snapshots.js";
import { answered, auditsCanRun, offLine, PHASE_STEPS, skipQuestion, toggled, underWayLine } from "./optional-steps.js";

describe("Each implementation phase runs (Kiln Optional Implementation Steps AC-STEPS-01)", () => {
  it("lists a phase's six steps in order, three of them fixed", () => {
    expect(PHASE_STEPS.map(step => step.name)).toEqual(["Build", "Deliverable review", "Test hardening", "Test & commit", "Refactor pass", "Push"]);
    expect(PHASE_STEPS.filter(step => step.fixed).map(step => step.name)).toEqual(["Build", "Test & commit", "Push"]);
    // No step shows an estimate of the time it takes.
    expect(PHASE_STEPS.map(step => (step.fixed ? "" : step.what)).join(" ")).not.toMatch(/\b(longest|minutes?|hours?|time)\b/i);
  });
});

describe("the line under a step that is off follows whether its audit can still run (AC-STEPS-03)", () => {
  const both = { delivery: true, test: true };
  const neither = { delivery: false, test: false };
  it("words each step as the PRD's table does", () => {
    expect(offLine("deliverableReview", both)).toBe("Skipped. A missed criterion is first caught by the delivery audit after the last phase.");
    expect(offLine("deliverableReview", neither)).toBe("Skipped. Nothing in this run checks the phases still to come against the acceptance criteria.");
    expect(offLine("testHardening", both)).toBe("Skipped. The test audit after the last phase finds the gaps and fixes them then.");
    expect(offLine("testHardening", neither)).toBe("Skipped. Each phase still writes its tests, and the full suite must pass before it commits. Nothing strengthens the tests later.");
    expect(offLine("refactorPass", both)).toBe(offLine("refactorPass", neither));
    expect(offLine("refactorPass", both)).toBe("Skipped. Nothing tidies this code later.");
  });

  it("follows each step's own audit when one can still run and the other cannot", () => {
    const deliveryOnly = { delivery: true, test: false };
    const testOnly = { delivery: false, test: true };
    expect(offLine("deliverableReview", deliveryOnly)).toBe("Skipped. A missed criterion is first caught by the delivery audit after the last phase.");
    expect(offLine("testHardening", deliveryOnly)).toBe("Skipped. Each phase still writes its tests, and the full suite must pass before it commits. Nothing strengthens the tests later.");
    expect(offLine("deliverableReview", testOnly)).toBe("Skipped. Nothing in this run checks the phases still to come against the acceptance criteria.");
    expect(offLine("testHardening", testOnly)).toBe("Skipped. The test audit after the last phase finds the gaps and fixes them then.");
  });

  it("reads whether an audit can run from its kind being open: closed at 0 and once every loop is used", () => {
    expect(auditsCanRun({ auditLoops: auditLoopsView() })).toEqual({ delivery: true, test: true });
    expect(auditsCanRun({ auditLoops: auditLoopsView({ delivery: { used: 4, limit: 4, closed: true, floor: 4, skipped: false }, test: { used: 0, limit: 0, closed: true, floor: 0, skipped: true } }) })).toEqual({ delivery: false, test: false });
    expect(auditsCanRun({ auditLoops: auditLoopsView({ delivery: { used: 0, limit: 0, closed: true, floor: 0, skipped: true } }) })).toEqual({ delivery: false, test: true });
    expect(auditsCanRun({ auditLoops: auditLoopsView({ test: { used: 2, limit: 2, closed: true, floor: 2, skipped: false } }) })).toEqual({ delivery: true, test: false });
    // Before a snapshot carries the loops, from the limits shown: the defaults of 4.
    expect(auditsCanRun({})).toEqual({ delivery: true, test: true });
  });
});

describe("the question before deliverable review is skipped (AC-STEPS-04)", () => {
  it("says what deliverable review is and what is lost, adding the extra phase only while a delivery audit can run", () => {
    expect(skipQuestion(true)).toEqual({ title: "Skip deliverable review?", body: "It is the only check inside a phase that the build does what the requirements ask. Without it, a missed criterion is first caught by the delivery audit after the last phase, and repairing it then takes another phase." });
    expect(skipQuestion(false).body).toBe("It is the only check inside a phase that the build does what the requirements ask. Without it, nothing in this run checks the phases still to come against the acceptance criteria.");
  });

  it("opens on unticking Deliverable review and saves nothing until Skip it", () => {
    expect(toggled("deliverableReview", false)).toEqual({ asking: true });
    expect(answered("keep")).toEqual({ asking: false });
    expect(answered("skip")).toEqual({ asking: false, save: { deliverableReview: false } });
  });

  it("saves ticking it again, and either other step, at once, closing the question", () => {
    expect(toggled("deliverableReview", true)).toEqual({ asking: false, save: { deliverableReview: true } });
    expect(toggled("testHardening", false)).toEqual({ asking: false, save: { testHardening: false } });
    expect(toggled("refactorPass", true)).toEqual({ asking: false, save: { refactorPass: true } });
  });
});

describe("the line while a phase is under way (AC-STEPS-05)", () => {
  it("says a change applies from the next phase and names the phase under way", () => {
    expect(underWayLine({ id: "3", title: "Carrier label purchase" })).toBe("A change applies from the next phase to start. Phase 3 keeps the steps it started with.");
  });
});
