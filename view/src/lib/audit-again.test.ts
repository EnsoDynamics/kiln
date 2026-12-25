// The audit's work line when it added phases the plan can't place (Kiln Run It Again AC-PAGE-03).

import { describe, expect, it } from "vitest";
import type { CompletionPhase } from "../../../src/engine/stopped-audit.js";
import { auditWorkLine, unplacedPhases } from "./audit-again.js";

const work = (...completionPhases: CompletionPhase[]) => ({ repositories: [{ name: "acme-shop", commits: [{ sha: "1", subject: "" }], uncommittedFiles: 0 }], completionPhases, reportExists: false, nothingYet: false });
const placed = { id: "4", title: "Refunds" }, unplaced = { id: "x", title: "Exports", unplaced: { file: "phase-x-exports.md", problem: "It has a phase id Kiln can't read." } };

describe("the audit's work so far", () => {
  it("counts every completion phase and says which aren't in the phase plan, and why", () => {
    expect(auditWorkLine(work(placed))).toBe("1 completion phase added · 1 commit · no report");
    expect(auditWorkLine(work(unplaced))).toBe("1 completion phase added, not in the phase plan · 1 commit · no report");
    expect(auditWorkLine(work(placed, placed, unplaced))).toBe("3 completion phases added, 1 not in the phase plan · 1 commit · no report");
    // Two with one ID share a reason, which the card gives once.
    expect(auditWorkLine(work(unplaced, unplaced))).toBe("2 completion phases added, not in the phase plan · 1 commit · no report");
    expect(unplacedPhases(work(unplaced, unplaced))).toEqual(["It has a phase id Kiln can't read."]);
    expect([unplacedPhases(work(placed)), unplacedPhases(work(placed, unplaced))]).toEqual([[], ["It has a phase id Kiln can't read."]]);
  });

  it("sums the commits and uncommitted files of every repository", () => {
    const repositories = [{ name: "acme-shop", commits: [{ sha: "1", subject: "" }], uncommittedFiles: 1 }, { name: "harbor-ledger", commits: [{ sha: "2", subject: "" }, { sha: "3", subject: "" }], uncommittedFiles: 3 }];
    expect(auditWorkLine({ ...work(), repositories })).toBe("3 commits · 4 files not committed · no report");
  });
});
