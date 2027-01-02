import { describe, expect, it } from "vitest";
import { phaseSummary } from "./phase-document.js";

describe("phaseSummary (Kiln Follow Your Run UI AC-PLAN-05)", () => {
  it.each<[string, string, string | undefined]>([
    ["every paragraph up to the next section", "# Phase 1: Intake\n\n## Summary\n\nSave the request.\n\n- Once\n\n## Phase dependencies\nNone.\n", "Save the request.\n\n- Once"],
    ["a summary that ends the document", "# Phase 1: Intake\n\n## Summary\nSave it.", "Save it."],
    ["none without the section", "# Phase 1: Intake\n\n## Phase dependencies\nNone.\n", undefined],
    ["none for a section left empty", "# Phase 1: Intake\n\n## Summary\n\n## Phase dependencies\nNone.\n", undefined],
  ])("reads %s", (_name, markdown, summary) => expect(phaseSummary(markdown)).toBe(summary));
});
