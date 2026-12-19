import { expect, it } from "vitest";
import { validateInstruction } from "../control/commands.js";
import { dropUnmetFinish, FEEDBACK_LIMIT_BYTES, feedbackProblem, newRequirements, prdDirectoryOf, readStageReport, reviewDue } from "./stages.js";

const block = (data: unknown) => "```kiln-report\n" + JSON.stringify(data) + "\n```";
const report = { kilnReport: 1, ran: [], finished: true, next: { kind: "build", skill: "build", title: "Build", reaches: [] }, milestones: [] };

it("uses only the last report and treats build next as a final-review milestone", () => {
  const parsed = readStageReport(block(report), "stage");
  expect(parsed?.milestones).toEqual([{ name: "requirements_finished", by: "earlier" }]);
  expect(reviewDue(parsed!.milestones!, newRequirements(), false)).toBe("final");
  expect(readStageReport(block(report) + "\n" + block({ ...report, next: { ...report.next, kind: "unexpected" } }), "stage")).toBeUndefined();
  expect(readStageReport(JSON.stringify(report), "stage")).toBeUndefined();
});

it("uses the stage standing, design presence, prior review and refresh request to select the early stop", () => {
  const state = newRequirements();
  const refined = [{ name: "prd_refined", by: "earlier" }] as const;
  expect(reviewDue([...refined], state, true)).toBeUndefined();
  expect(reviewDue([...refined], state, false)).toBe("early");
  state.earlyReviewHeld = true;
  expect(reviewDue([...refined], state, false)).toBeUndefined();
  state.refreshAsked = true;
  expect(reviewDue([...refined], state, false)).toBe("early");
  expect(reviewDue([...refined, { name: "requirements_finished", by: "this_session" }], state, false)).toBe("final");
});

it("reads each message's outcome and what changed, and refuses a report whose message outcomes don't read", () => {
  const parsed = readStageReport(block({ ...report, messages: [{ id: "m-1", outcome: "worked_in" }, { id: "m-2", outcome: "not_worked_in" }], changes: ["Staff can look up a balance."] }), "feedback");
  expect(parsed?.messages).toEqual([{ id: "m-1", outcome: "worked_in" }, { id: "m-2", outcome: "not_worked_in" }]);
  expect(parsed?.changes).toEqual(["Staff can look up a balance."]);
  expect(readStageReport(block({ ...report, messages: [{ id: "m-1", outcome: "maybe" }] }), "feedback")).toBeUndefined();
  expect(readStageReport(block({ ...report, messages: "m-1" }), "stage")).toBeUndefined();
  // A review session takes no messages, so they are not read from its report.
  expect(readStageReport(block({ ...report, messages: [{ id: "m-1", outcome: "worked_in" }] }), "review")?.messages).toBeUndefined();
});

it("keeps a draft note only when the report gives statements or items left out (AC-NOTE-01)", () => {
  const draft = (statements: string[], leftOut: string[]) => readStageReport(block({ ...report, draft: { statements, leftOut } }), "stage")?.draft;
  expect(draft([], [])).toBeUndefined();
  expect(draft(["Staff can look up a balance."], [])).toEqual({ statements: ["Staff can look up a balance."], leftOut: [] });
  expect(draft([], ["Refunds."])).toEqual({ statements: [], leftOut: ["Refunds."] });
});

it("takes feedback up to 32 KiB of well-formed text", () => {
  expect(feedbackProblem("x".repeat(FEEDBACK_LIMIT_BYTES))).toBeUndefined();
  expect(feedbackProblem("é".repeat(FEEDBACK_LIMIT_BYTES / 2 + 1))).toMatch(/32 KiB/);
  for (const bad of ["", "  \n", "a\0b", "\ud800", 7]) expect(feedbackProblem(bad)).toBeDefined();
});

it("reads a report that puts the build next without naming a skill for it, and the PRD's directory however the session wrote it", () => {
  const parsed = readStageReport(block({ ...report, next: { kind: "build" }, prdDirectory: "./docs/prds/count-boxes/" }), "stage");
  expect(parsed?.next).toEqual({ kind: "build", skill: "build", title: "Build", reaches: [] });
  expect(parsed?.prdDirectory).toBe("docs/prds/count-boxes");
  expect(prdDirectoryOf("docs/changes/returns/returns-prd.md")).toBe("docs/changes/returns");
  expect(prdDirectoryOf("docs/prds/count-boxes")).toBe("docs/prds/count-boxes");
  // A requirements stage must still be named.
  expect(readStageReport(block({ ...report, next: { kind: "requirements", reaches: [] } }), "stage")).toBeUndefined();
});

it("takes requirements_finished out of a report only when no phase plan is written and a requirements stage is next (AC-PLAN-08)", () => {
  const given = (next: unknown) => readStageReport(block({ ...report, ran: [{ skill: "autonomous-design-refinement", title: "Refine the design" }], next,
    milestones: [{ name: "design_ready", by: "earlier" }, { name: "requirements_finished", by: "this_session" }] }), "stage")!;
  const overview = { kind: "requirements", skill: "technical-design-overview", title: "Technical design overview", reaches: [] };
  const unmet = given(overview);
  expect(dropUnmetFinish(unmet, false)).toBe(true);
  expect(unmet.milestones).toEqual([{ name: "design_ready", by: "earlier" }]);
  expect(reviewDue(unmet.milestones!, newRequirements(), true)).toBeUndefined();
  // With the phase plan written, a requirements stage may still follow: the method's own final review.
  const written = given(overview);
  expect(dropUnmetFinish(written, true)).toBe(false);
  expect(reviewDue(written.milestones!, newRequirements(), true)).toBe("final");
  // The build next finishes the requirements with or without phase documents (AC-FINAL-06).
  const build = given({ kind: "build" });
  expect(dropUnmetFinish(build, false)).toBe(false);
  expect(build.milestones).toContainEqual({ name: "requirements_finished", by: "this_session" });
  // A review session's report carries no milestones.
  expect(dropUnmetFinish(readStageReport(block(report), "review")!, false)).toBe(false);
});

it("validates feedback command inputs for start_build and refinement_confirmed (AC-FINAL-03, AC-STAGE-06)", () => {
  const feedback = (inputs: Record<string, unknown>) => validateInstruction({ command_id: "c1", execution_id: "e1", status_token: "e1:s1", action: "feedback", inputs });
  expect(feedback({ text: "Ship it.", start_build: true }).inputs).toEqual({ start_build: true, text: "Ship it." });
  expect(feedback({ text: "Ship it.", start_build: true, refinement_confirmed: true }).inputs).toEqual({ refinement_confirmed: true, start_build: true, text: "Ship it." });
  expect(() => feedback({ text: "x", stop_again: true, start_build: true })).toThrow(/cannot be used together/);
  expect(() => feedback({ text: "x", refinement_confirmed: true })).toThrow(/goes with --start-build/);
  expect(() => feedback({ text: "x", start_build: false })).toThrow(/takes no value/);
  expect(() => feedback({ text: "x", start_build: true, refinement_confirmed: false })).toThrow(/takes no value/);
});
