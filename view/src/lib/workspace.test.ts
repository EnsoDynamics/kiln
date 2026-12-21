// What the pages say of a phase's own worktree (Kiln Parallel Phases AC-TREE-02, AC-MERGE-03).
import { expect, it } from "vitest";
import { workspaceKeptLine, workspaceNote } from "./workspace.js";

const place = { folder: "~/w/gift-cards-phase-2", branch: "wt/gift-cards-phase-2" };

it("names the stopped phase's worktree and what marking it complete does", () => {
  expect(workspaceNote(place, "Phase 2", false)).toEqual({ heading: "Phase 2 has its own worktree", lines: [
    "It works in ~/w/gift-cards-phase-2, on the branch wt/gift-cards-phase-2.",
    "Marking it complete keeps that worktree and starts the phases that wait for it without its work.",
  ] });
  expect(workspaceNote(place, "Phase 2", true).heading).toBe("Phase 2 has its own workspace");
});

it("says when the worktree and branch have gone, and whether the Closed line is on origin", () => {
  const lines = (closedOnOrigin?: boolean) => workspaceNote({ ...place, gone: ["shop"], allGone: true, ...(closedOnOrigin === undefined ? {} : { closedOnOrigin }) }, "Phase 2", false);
  expect(lines(true)).toEqual({ heading: "Phase 2’s own worktree is gone", lines: [
    "The worktree ~/w/gift-cards-phase-2 and its branch wt/gift-cards-phase-2 are already gone. Its Closed line is in the feature branch on origin.",
    "Marking it complete starts the phases that wait for it, and Kiln records no pushed commit for it. Resuming makes both again from the feature branch.",
  ] });
  expect(lines(false).lines[0]).toContain("Its Closed line isn’t in the feature branch on origin.");
  expect(lines().lines[0]).toContain("Kiln couldn’t tell whether its Closed line is");
});

it("names the repositories whose branch has gone when others still have theirs", () => {
  const note = workspaceNote({ ...place, gone: ["api", "web"] }, "Phase 2", true);
  expect(note.lines[0]).toContain("already gone in api and web, so Kiln can’t tell whether its work there is in the feature branch.");
  expect(note.lines[1]).toContain("keeps that workspace");
});

it("says where a finished phase's worktree still is, and why", () => {
  expect(workspaceKeptLine({ ...place, reason: "fatal: cannot remove a locked working tree" })).toBe("~/w/gift-cards-phase-2, on the branch wt/gift-cards-phase-2. fatal: cannot remove a locked working tree");
});
