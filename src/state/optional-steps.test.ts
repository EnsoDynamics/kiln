// Kiln Optional Implementation Steps: the setting, the request's words, the row line and the pull
// request's sentence (AC-STEPS-02, AC-PASS-01, AC-SHOW-03, AC-SHOW-04).
import { describe, expect, it } from "vitest";
import { assertPhaseSteps, assertStepsOff, changedStepsOff, phaseSkips, rowSkipsLine, skipList, skippedStepsSentence, stepsOffOf, stepsOn } from "./optional-steps.js";
import { phaseSessionPrompt, resumePrompt, skipRequest, type PhasePromptValues } from "../session/prompts.js";

describe("the setting (AC-STEPS-02)", () => {
  it("has every step on when nothing is saved", () => {
    expect(stepsOn({})).toEqual({ deliverable_review: true, test_hardening: true, refactor_pass: true });
    expect(stepsOn({ stepsOff: [] })).toEqual({ deliverable_review: true, test_hardening: true, refactor_pass: true });
    expect(stepsOffOf({ stepsOff: ["refactor_pass", "deliverable_review"] })).toEqual(["deliverable_review", "refactor_pass"]);
  });

  it("changes only the steps a change names", () => {
    expect(changedStepsOff(["test_hardening"], { refactor_pass: false })).toEqual(["test_hardening", "refactor_pass"]);
    expect(changedStepsOff(["test_hardening", "refactor_pass"], { test_hardening: true })).toEqual(["refactor_pass"]);
    expect(changedStepsOff([], {})).toEqual([]);
  });

  it("refuses a malformed saved value", () => {
    expect(() => assertStepsOff(["tests"])).toThrow();
    expect(() => assertStepsOff("test_hardening")).toThrow();
    expect(() => assertPhaseSteps({ askedToSkip: ["refactor_pass"] })).toThrow();
    expect(() => assertPhaseSteps({ askedToSkip: ["refactor_pass"], ranAnyway: [] })).not.toThrow();
  });
});

describe("the request's words (AC-PASS-01, AC-PASS-02, AC-PASS-03)", () => {
  const values: PhasePromptValues = { phaseDoc: "docs/prds/returns/phase-1-intake.md", featureName: "Returns", prdFile: "docs/prds/returns/returns-prd.md", worktreePath: "/w", branch: "feature/returns", baseBranch: "develop", parentFolder: "~/devel" };

  it("names the steps in the method's own words, in run order", () => {
    expect(skipList(["refactor_pass", "deliverable_review", "test_hardening"])).toBe("deliverable review, test hardening and the refactor pass");
    expect(skipRequest(["refactor_pass", "test_hardening"])).toBe("The person running this PRD has asked to skip test hardening and the refactor pass in this phase.");
    expect(skipRequest([])).toBeUndefined();
  });

  it("puts the request in its own paragraph just before the paragraph that says nobody is watching", () => {
    const prompt = phaseSessionPrompt({ ...values, skipSteps: ["test_hardening"] });
    expect(prompt).toContain("\n\nThe person running this PRD has asked to skip test hardening in this phase.\n\nNobody is watching this session");
  });

  it("puts the request before the same paragraph in a multi-repository PRD's workspace prompt", () => {
    const workspace = { folder: "/w/returns", repositories: [{ name: "shop", github: "acme/shop", worktreePath: "/w/returns/shop", baseBranch: "develop", isPrd: true }, { name: "billing", github: "acme/billing", worktreePath: "/w/returns/billing", baseBranch: "main", isPrd: false }] };
    const prompt = phaseSessionPrompt({ ...values, workspace, skipSteps: ["deliverable_review", "refactor_pass"] } as PhasePromptValues);
    expect(prompt).toContain("\n\nThe person running this PRD has asked to skip deliverable review and the refactor pass in this phase.\n\nNobody is watching this session");
  });

  it("leaves a phase that skips nothing with the prompt it had", () => {
    expect(phaseSessionPrompt({ ...values, skipSteps: [] })).toBe(phaseSessionPrompt(values));
    expect(phaseSessionPrompt(values)).not.toContain("asked to skip");
  });

  it("restates the request when a phase conversation is resumed, and never for a pull-request session", () => {
    const resumed = resumePrompt({ cause: "sigint", time: "2026-12-07T15:00:00Z", phaseDoc: values.phaseDoc, skipSteps: ["deliverable_review"] });
    const paragraphs = resumed.split("\n\n");
    // Last but for how the session gives Kiln its question, which ends every prompt (Kiln Follow Your Run UI AC-STOP-01).
    expect(paragraphs).toContain("The person running this PRD has asked to skip deliverable review in this phase.");
    expect(resumePrompt({ cause: "sigint", time: "2026-12-07T15:00:00Z", skipSteps: ["deliverable_review"] })).not.toContain("asked to skip");
  });
});

describe("what a phase shows (AC-SHOW-03, AC-SHOW-04)", () => {
  it("drops a step that ran anyway from the skipped steps", () => {
    expect(phaseSkips({ askedToSkip: ["deliverable_review", "refactor_pass"], ranAnyway: ["deliverable_review"] })).toEqual({ skipped: ["refactor_pass"], ranAnyway: ["deliverable_review"] });
  });

  it("words a row by whether the phase has finished, is under way or has not started", () => {
    expect(rowSkipsLine({ when: "skipped", steps: ["test_hardening", "refactor_pass"], ranAnyway: [] })).toBe("Skipped test hardening and the refactor pass");
    expect(rowSkipsLine({ when: "skipping", steps: ["refactor_pass"], ranAnyway: [] })).toBe("Skipping the refactor pass");
    expect(rowSkipsLine({ when: "will_skip", steps: ["deliverable_review"], ranAnyway: [] })).toBe("Will skip deliverable review");
    expect(rowSkipsLine({ when: "skipped", steps: ["refactor_pass"], ranAnyway: ["deliverable_review", "test_hardening"] })).toBe("Skipped the refactor pass. Deliverable review and test hardening ran, though this phase was asked to skip them");
  });

  it("counts each skipped step over the phases counted, and says nothing when none skipped one", () => {
    const none = { skipped: [], ranAnyway: [] };
    expect(skippedStepsSentence([{ skipped: ["test_hardening", "refactor_pass"], ranAnyway: [] }, { skipped: ["test_hardening"], ranAnyway: [] }, none])).toBe("Skipped steps: test hardening in 2 of 3 phases; the refactor pass in 1 of 3 phases.");
    expect(skippedStepsSentence([{ skipped: ["refactor_pass"], ranAnyway: [] }])).toBe("Skipped steps: the refactor pass in 1 of 1 phase.");
    expect(skippedStepsSentence([none, { skipped: [], ranAnyway: ["refactor_pass"] }])).toBeUndefined();
  });
});
