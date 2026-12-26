// What the pages say of a phase's own worktree (Kiln Parallel Phases AC-TREE-02, AC-MERGE-03).
import { expect, it } from "vitest";
import { workspaceKeptLine, workspaceNote } from "./workspace.js";

const place = { folder: "~/w/gift-cards-phase-2", branch: "wt/gift-cards-phase-2" };

it("says where the stopped phase works and what marking it done does", () => {
  expect(workspaceNote(place, "Phase 2", false)).toEqual({
    line: "Phase 2 works in its own worktree, ~/w/gift-cards-phase-2, on the branch wt/gift-cards-phase-2.",
    marking: "Marking it done keeps that worktree and starts the phases that wait for phase 2 without its work.",
  });
  expect(workspaceNote(place, "Phase 2", true).line).toContain("its own workspace");
});

it("says what of its work the waiting phases start from once some of it is merged back (Kiln Follow Your Run UI AC-WAIVE-02)", () => {
  const marking = (merged: "all" | "part") => workspaceNote({ ...place, merged }, "Phase 2", false).marking;
  expect(marking("all")).toBe("Marking it done keeps that worktree and starts the phases that wait for phase 2 from its work as it is now.");
  expect(marking("part")).toBe("Marking it done keeps that worktree and starts the phases that wait for phase 2 with only the part of its work that is merged back.");
});

it("says when the worktree and branch have gone, and whether the Closed line is on origin", () => {
  const note = (closedOnOrigin?: boolean) => workspaceNote({ ...place, gone: ["shop"], allGone: true, ...(closedOnOrigin === undefined ? {} : { closedOnOrigin }) }, "Phase 2", false);
  expect(note(true)).toEqual({
    line: "Phase 2’s own worktree, ~/w/gift-cards-phase-2, and its branch wt/gift-cards-phase-2 are already gone. Its Closed line is in the feature branch on origin.",
    marking: "Marking it done starts the phases that wait for phase 2, and Kiln records no pushed commit for it. Resuming makes both again from the feature branch.",
  });
  expect(note(false).line).toContain("Its Closed line isn’t in the feature branch on origin.");
  expect(note().line).toContain("Kiln couldn’t tell whether its Closed line is");
});

it("names the repositories whose branch has gone when others still have theirs", () => {
  const note = workspaceNote({ ...place, gone: ["api", "web"] }, "Phase 2", true);
  expect(note.line).toContain("already gone in api and web, so Kiln can’t tell whether its work there is in the feature branch.");
  expect(note.marking).toContain("keeps that workspace");
});

it("says where a finished phase's worktree still is, and why", () => {
  expect(workspaceKeptLine({ ...place, reason: "fatal: cannot remove a locked working tree" })).toBe("~/w/gift-cards-phase-2, on the branch wt/gift-cards-phase-2. fatal: cannot remove a locked working tree");
});
