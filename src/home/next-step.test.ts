// Which requirements stage a PRD worked on by hand stands before (Kiln Home Next Step AC-NEXT-03, AC-NEXT-07): a history that
// can't be read, and records that conflict, leave the answer unknown rather than naming a step.

import { expect, it } from "vitest";
import type { RequirementsPlan } from "../requirements/plan.js";
import { BINDINGS_VERSION } from "../requirements/plan.js";
import { handRunStage, mergeStep, type CommitReader, type EvidenceSource } from "./next-step.js";

const plan: Pick<RequirementsPlan, "stages" | "bindings"> = {
  stages: [
    { skill: "prd-writing-standards", title: "Write the PRD", reaches: [] },
    { skill: "autonomous-prd-refinement", title: "Refine the PRD", reaches: ["prd_refined"] },
    { skill: "technical-design-writing-standards", title: "Write the technical design", reaches: [] },
    { skill: "autonomous-design-refinement", title: "Refine the design", reaches: ["design_ready"] },
  ],
  bindings: { version: BINDINGS_VERSION, routes: [], stages: [
    { done: [{ file: "{name}-prd.md" }, { commit: "draft PRD" }], fact: "PRD draft recorded" },
    { done: [{ commit: "PRD refinement complete" }], underway: [{ file: "{name}-prd-refinement-state.md" }], fact: "PRD refinement recorded" },
    { done: [{ file: "{name}-technical-design.md" }], fact: "Technical design draft recorded" },
    { done: [{ commit: "design refinement complete" }], underway: [{ file: "{name}-design-refinement-state.md" }], fact: "Design refinement recorded" },
  ] },
};
const source = (files: string[], commits: CommitReader): EvidenceSource => ({ folder: "returns", directory: "docs/changes/returns", files, content: async () => "", commits });

// Catches a history read that failed taken as "no such commit", which would name the refinement as next on a PRD whose later steps
// Kiln never saw.
it("leaves the step unknown when the PRD's history can't be read (AC-NEXT-03)", async () => {
  expect(await handRunStage(plan, source(["returns-prd.md"], async () => undefined))).toEqual({ kind: "unknown", reason: "Kiln couldn't read this PRD's history." });
});

// Catches two stages both under way settled by taking the first, when the records don't say which one the work is on.
it("leaves the step unknown when more than one stage shows under way (AC-NEXT-03)", async () => {
  const drafted: CommitReader = async words => words === "draft PRD";
  expect(await handRunStage(plan, source(["returns-prd.md", "returns-prd-refinement-state.md", "returns-design-refinement-state.md"], drafted)))
    .toMatchObject({ kind: "unknown", fact: "PRD draft recorded", reason: "Its records conflict: more than one stage shows under way." });
  // One under way is the stage to resume.
  expect(await handRunStage(plan, source(["returns-prd.md", "returns-design-refinement-state.md"], drafted))).toMatchObject({ kind: "stage", index: 3 });
});

// Catches the merge of work whose documents are on the shared branch named as a merge of that branch into itself (AC-NEXT-02, last row).
it("names the merge of a branch into the shared branch, and of the finished build when the work has no branch of its own (AC-NEXT-02)", () => {
  expect(mergeStep("feature/returns", "develop")).toBe("Merge feature/returns into develop");
  expect(mergeStep("develop", "develop")).toBe("Merge the finished build into develop");
  expect(mergeStep(undefined, "main")).toBe("Merge the finished build into main");
});
