// A home line's track (Kiln Home Next Step AC-PATH-01 to 05, AC-PATH-07): the stages in order, the
// requirements steps grouped by the milestones the method's rows reach, a piece for what can't be
// placed, skipped steps never done, and at most one step highlighted.

import { expect, it } from "vitest";
import { METHOD_SKIPS, TURNED_OFF } from "./audits.js";
import { barsOf, buildTrack, type TrackInput, type TrackStage } from "./track.js";
import type { PlanStage } from "../requirements/plan.js";
import { METHOD_STAGES, phases } from "../test-support/home-track.js";

const toCome = { delivery: { status: "to_come" }, test: { status: "to_come" } } as const;
const track = (change: Partial<TrackInput> = {}) => buildTrack({ stages: METHOD_STAGES, source: { done: true }, requirements: { finished: false, done: 0 }, build: { kind: "placeholder" }, audits: toCome, merge: "Merge feature/returns into develop", ...change });
const keys = (stages: TrackStage[]) => Object.fromEntries(stages.map(stage => [stage.key, stage.steps.map(step => step.key)]));
const statuses = (stages: TrackStage[]) => stages.flatMap(stage => stage.steps.map(step => `${step.key}:${step.status}`));
const highlighted = (stages: TrackStage[]) => stages.flatMap(stage => stage.steps).filter(step => !["done", "to_come", "skipped"].includes(step.status));

it("shows the seven stages in order, the method's requirements steps in the bar their milestones put them in (AC-PATH-01, AC-PATH-02)", () => {
  expect(barsOf(METHOD_STAGES).map(place => "bar" in place ? place.bar : place.between)).toEqual([0, 0, 1, 1, 1, 1, 2, 2]);
  const shown = track();
  expect(shown.map(stage => stage.name)).toEqual(["Source material", "PRD", "Technical design", "Review & plan", "Build", "Audits", "Merge"]);
  expect(keys(shown)).toEqual({
    source: ["source"],
    prd: ["requirement:prd-writing-standards#1", "requirement:autonomous-prd-refinement#1"],
    design: ["requirement:technical-design-writing-standards#1", "requirement:review-technical-design#1", "requirement:technical-design-overview#1", "requirement:autonomous-design-refinement#1"],
    review_plan: ["requirement:stakeholder-review-package#1", "requirement:phase-split#1"],
    // Before the phase plan is written, Build is one piece.
    build: ["build"], audits: ["delivery_audit", "test_audit"], merge: ["merge"],
  });
  // Each step carries its title and skill for its tip (AC-PATH-08).
  expect(shown[1]!.steps[1]).toEqual({ key: "requirement:autonomous-prd-refinement#1", title: "Refine the PRD", skill: "autonomous-prd-refinement", status: "to_come" });
  expect(shown[6]!.steps[0]).toMatchObject({ title: "Merge feature/returns into develop", status: "to_come" });
});

it("follows a method that renames, adds or repeats a stage, and keeps one piece for steps it can't place (AC-PATH-02)", () => {
  // A stage added to the design bar and a skill run twice: each its own piece, keyed by occurrence.
  const added: PlanStage[] = [...METHOD_STAGES.slice(0, 4), { skill: "security-review", title: "Check security", reaches: [] }, ...METHOD_STAGES.slice(4, 6), { skill: "autonomous-design-refinement", title: "Refine the design again", reaches: [] }, ...METHOD_STAGES.slice(6)];
  const shown = track({ stages: added });
  expect(keys(shown).design).toEqual(["requirement:technical-design-writing-standards#1", "requirement:review-technical-design#1", "requirement:security-review#1", "requirement:technical-design-overview#1", "requirement:autonomous-design-refinement#1"]);
  expect(keys(shown).review_plan).toEqual(["requirement:autonomous-design-refinement#2", "requirement:stakeholder-review-package#1", "requirement:phase-split#1"]);
  // With no design_ready milestone, the stages between prd_refined and requirements_finished could be in either bar: each keeps one piece for them.
  const missing = METHOD_STAGES.map(stage => stage.skill === "autonomous-design-refinement" ? { ...stage, reaches: [] } : stage);
  const unplaced = track({ stages: missing, requirements: { finished: false, done: 4 } });
  expect(keys(unplaced).prd).toEqual(["requirement:prd-writing-standards#1", "requirement:autonomous-prd-refinement#1"]);
  expect(unplaced[2]!.steps.map(step => [step.key, step.title, step.status])).toEqual([["requirement:design", "Technical design", "to_come"]]);
  expect(unplaced[3]!.steps.map(step => [step.key, step.title, step.status])).toEqual([["requirement:review_plan", "Review & plan", "to_come"]]);
  // Beside placed steps, the bar's piece for the rest says so.
  const partly: PlanStage[] = [...missing, { skill: "phase-check", title: "Check the phases", reaches: [] }];
  expect(track({ stages: partly })[3]!.steps.map(step => [step.key, step.title])).toEqual([["requirement:phase-check#1", "Check the phases"], ["requirement:review_plan", "Other steps in Review & plan"]]);
  // Its piece is done once every stage it may stand for is.
  expect(track({ stages: missing, requirements: { finished: false, done: 7 } })[2]!.steps[0]!.status).toBe("to_come");
  expect(track({ stages: missing, requirements: { finished: false, done: 8 } })[2]!.steps[0]!.status).toBe("done");
  // Without a plan read, each requirements bar is one piece, filled by the milestones the run recorded.
  const unread = track({ stages: [], requirements: { finished: false, done: 0, reached: ["prd_refined"] } });
  expect(statuses(unread).slice(0, 4)).toEqual(["source:done", "requirement:prd:done", "requirement:design:to_come", "requirement:review_plan:to_come"]);
});

it("marks a step done only on its evidence, and highlights the next step only where it is known (AC-PATH-03)", () => {
  const shown = track({ requirements: { finished: false, done: 3 }, next: { at: { requirement: 3 }, status: "next" } });
  expect(statuses(shown).slice(0, 6)).toEqual(["source:done", "requirement:prd-writing-standards#1:done", "requirement:autonomous-prd-refinement#1:done", "requirement:technical-design-writing-standards#1:done", "requirement:review-technical-design#1:next", "requirement:technical-design-overview#1:to_come"]);
  expect(highlighted(shown).map(step => step.key)).toEqual(["requirement:review-technical-design#1"]);
  // Source material not yet ready is not done.
  expect(track({ source: { done: false } })[0]!.steps[0]!.status).toBe("to_come");
  // Phases: closed leaves done, the next highlighted, and Build names the count while a phase is next (AC-PATH-07).
  const building = track({ requirements: { finished: true }, build: { kind: "phases", leaves: phases(7, 4) }, next: { at: { phase: "5" }, status: "running_now" } });
  expect(building[4]!.name).toBe("Build · 4 of 7 phases");
  expect(building[4]!.steps.map(step => step.status)).toEqual(["done", "done", "done", "done", "running_now", "to_come", "to_come"]);
  expect(building[4]!.steps[4]).toMatchObject({ title: "Phase 5: P5 (5 of 7)", skill: "implement-from-requirements" });
  expect(track({ requirements: { finished: true }, build: { kind: "phases", leaves: phases(1, 0) }, next: { at: { phase: "1" }, status: "next" } })[4]!.name).toBe("Build · 0 of 1 phase");
  // A phase reached through the frontier, as on a line stopped in it, counts too.
  expect(track({ requirements: { finished: true }, build: { kind: "phases", leaves: phases(7, 3) }, next: { at: "frontier", status: "needs_you" } })[4]!.name).toBe("Build · 3 of 7 phases");
  // An audit next keeps Build's plain name.
  expect(track({ requirements: { finished: true }, build: { kind: "phases", leaves: phases(2, 2) }, next: { at: "delivery_audit", status: "next" } })[4]!.name).toBe("Build");
  // A stage the plan can't place in one bar has no piece of its own, so nothing is highlighted for it.
  const missing = METHOD_STAGES.map(stage => stage.skill === "autonomous-design-refinement" ? { ...stage, reaches: [] } : stage);
  expect(highlighted(track({ stages: missing, requirements: { finished: false, done: 3 }, next: { at: { requirement: 3 }, status: "next" } }))).toEqual([]);
  // Merge waiting for the person says Needs you (AC-PATH-08).
  expect(track({ requirements: { finished: true }, build: { kind: "phases", leaves: phases(2, 2) }, audits: { delivery: { status: "done" }, test: { status: "done" } }, next: { at: "merge", status: "needs_you" } })[6]!.steps[0]!.status).toBe("needs_you");
});

it("highlights the first step to come for a line whose record says how far it got, unless that step can't be placed (AC-PATH-03)", () => {
  expect(highlighted(track({ requirements: { finished: false, done: 2 }, next: { at: "frontier", status: "needs_you" } })).map(step => step.key)).toEqual(["requirement:technical-design-writing-standards#1"]);
  const missing = METHOD_STAGES.map(stage => stage.skill === "autonomous-design-refinement" ? { ...stage, reaches: [] } : stage);
  expect(highlighted(track({ stages: missing, requirements: { finished: false, done: 2 }, next: { at: "frontier", status: "next" } }))).toEqual([]);
});

it("draws a step the work goes past, or an audit turned off, as skipped with why, never done and never next (AC-PATH-05)", () => {
  // A PRD built whole without a technical design, its audits skipped.
  const whole = track({ requirements: { finished: true, designSkipped: true }, build: { kind: "whole", done: true }, audits: { delivery: { status: "skipped", reason: METHOD_SKIPS }, test: { status: "skipped", reason: TURNED_OFF } }, next: { at: "delivery_audit", status: "next" } });
  expect(whole[2]!.steps.every(step => step.status === "skipped" && step.reason === METHOD_SKIPS)).toBe(true);
  expect(whole[4]!.steps).toEqual([{ key: "build", title: "Build the whole PRD in one session", skill: "implement-from-requirements", status: "done" }]);
  expect(whole[5]!.steps.map(step => [step.status, step.reason])).toEqual([["skipped", METHOD_SKIPS], ["skipped", TURNED_OFF]]);
  expect(highlighted(whole)).toEqual([]);
  // A method with no stage in the design bar: that bar is one skipped piece.
  const noDesign: PlanStage[] = [METHOD_STAGES[0]!, { ...METHOD_STAGES[1]!, reaches: ["prd_refined", "design_ready"] }, METHOD_STAGES[7]!];
  const shown = track({ stages: noDesign });
  expect(shown[2]!.steps).toEqual([{ key: "requirement:design", title: "Technical design", status: "skipped", reason: METHOD_SKIPS }]);
});

it("outlines every phase in progress side by side, and only them (Kiln Parallel Phases AC-PAGE-03)", () => {
  const building = track({ requirements: { finished: true }, build: { kind: "phases", leaves: phases(6, 2) }, next: { at: { phases: ["3", "4"] }, status: "running_now" } });
  expect(highlighted(building).map(step => step.key)).toEqual(["phase:3", "phase:4"]);
  expect(building[4]!.steps.find(step => step.key === "phase:5")!.status).toBe("to_come");
});
