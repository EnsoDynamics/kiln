// A home line's track as its steps' statuses, by step key, for tests (Kiln Home Next Step AC-PATH-03).
//
//   statuses(line)  // { source: "done", "requirement:prd": "to_come", "phase:3": "next", delivery_audit: "to_come", … }

import type { HomeItem } from "../home/scan.js";
import type { PlanStage } from "../requirements/plan.js";
import type { PlannedPhase } from "../plan/phase-plan.js";

export const statuses = (line: Pick<HomeItem, "track">): Record<string, string> =>
  Object.fromEntries((line.track ?? []).flatMap(stage => stage.steps.map(step => [step.key, step.status])));

/** The name each stage shows, in order: "Build · 2 of 3 phases" while a phase is next. */
export const stageNames = (line: Pick<HomeItem, "track">): string[] => (line.track ?? []).map(stage => stage.name);

/** The requirements stages of the method's plan as Kiln reads it today, for building tracks in tests. */
export const METHOD_STAGES: PlanStage[] = [
  { skill: "prd-writing-standards", title: "Write the PRD", reaches: [] },
  { skill: "autonomous-prd-refinement", title: "Refine the PRD", reaches: ["prd_refined"] },
  { skill: "technical-design-writing-standards", title: "Write the technical design", reaches: [] },
  { skill: "review-technical-design", title: "Review the technical design", reaches: [] },
  { skill: "technical-design-overview", title: "Write the design overview", reaches: [] },
  { skill: "autonomous-design-refinement", title: "Refine the design", reaches: ["design_ready"] },
  { skill: "stakeholder-review-package", title: "Make the stakeholder review", reaches: ["review_made"] },
  { skill: "phase-split", title: "Plan the phases", reaches: ["requirements_finished"] },
];

/** `count` phases, the first `closed` of them closed, as the plan reads them. */
export const phases = (count: number, closed: number): PlannedPhase[] => Array.from({ length: count }, (_, index) => ({ id: String(index + 1), fileName: `phase-${index + 1}-p.md`, title: `Phase ${index + 1}: P${index + 1}`, closed: index < closed, repositories: [], splitInto: undefined, citedCriteria: [], dependenciesText: undefined }));
