import { describe, expect, it } from "vitest";
import { branchHolds, otherPrdWarning } from "./taken-branch-words.js";

const now = new Date("2026-12-26T12:00:00Z");

describe("what a row says of a branch that has the build's name (Kiln Start the Build Repositories AC-TAKEN-01)", () => {
  it.each([
    ["checkout", { base: "develop", count: 3, last: "2026-12-02T12:00:00Z" }, "in its checkout but not on origin, with 3 commits that aren’t in develop. The last was on Dec 2."],
    ["both", { base: "main", count: 1, last: "2025-11-30T12:00:00Z" }, "in its checkout and on origin, with 1 commit that isn’t in main. It was made on Nov 30, 2025."],
    ["origin", { base: "develop", count: 0 }, "on origin but not in its checkout. It holds nothing that develop doesn’t."],
    ["origin", undefined, "on origin but not in its checkout."],
  ] as const)("%s, %o", (where, commits, words) => {
    expect(branchHolds({ where, ...(commits ? { commits } : {}) }, now)).toBe(words);
  });
  it("says whose branch it is, and what to do first, when Kiln made it for another PRD", () => {
    const first = "If that PRD isn’t finished, finish it before you rename the branch. Its run can’t go on without it.";
    expect(otherPrdWarning({ feature: "Gift cards" })).toBe(`That branch is the feature branch of Gift cards, which Kiln has started. ${first}`);
    expect(otherPrdWarning({ feature: "Gift cards", phase: "2a" })).toBe(`That is Kiln’s branch for phase 2a of Gift cards, which Kiln has started. ${first}`);
  });
});
