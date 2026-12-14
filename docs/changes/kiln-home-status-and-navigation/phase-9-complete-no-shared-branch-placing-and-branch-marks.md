# Phase 9: Place a started run where the shared branch is unknown, and finish the branch marks

**Closed:** 2026-12-04

**Added by delivery audit:** 2026-12-04, after every planned phase and completion phases 7 and 8 closed. It builds what phases 1 and 7 left out of the criteria below.
**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md) — relevant sections: "Placing" ("A PRD the local shared branch doesn't hold yet"); "Branches"
**Phase plan:** [Execution order](kiln-home-status-and-navigation-phase-plan.md)
**Model tier:** standard

## Summary
In a repository where Kiln can't tell the shared branch, a started run whose phases are all built is listed as Ready to merge, and under Finished once merged, judged against the branch the run was started from. A run from source material whose branch holds committed documents is marked Not merged, an initiative list with uncommitted changes is marked Not committed even when its rows can't be read, and source material found only in a worktree names that worktree's branch.

## Acceptance criteria covered
AC-GROUP-01 (completes it; owned by phase 1), AC-BRANCH-02 (completes it; owned by phase 1)

## What the audit found missing
- **AC-GROUP-01:** in a repository where Kiln can't tell the shared branch, a started run never reaches the only-the-merge-is-left row or Finished, though the design has only a PRD with no started run skip them ("A started run reads its record's base, as always"). `src/home/scan.ts` `scanRepository` sets `merged = !!shared && …` and builds `sharedTips` only from `shared`, and `facts()` sets `onlyMergeLeft = !input.noShared && …` and `merged: !input.noShared && input.merged` for every line. A completed run with every phase built then sits under Idle as "Not running", and once merged it still never reaches Finished. Judge a started run against its record's `settings.baseBranch` (local and origin's copy); the Ready to merge sentence and `finished.mergedInto`, which use `shared`, then name that branch.
- **AC-BRANCH-02:** search: every place `src/home/scan.ts` `scanRepository` sets a line's branch name or marks (`readName`, `notMerged`, `readRemoteOnly` and `marks` in the PRD loop, the run-from-source-material line's `branch`, and each `addSource(..., branchName/marks)` draft). Failing sites:
  - A run from source material never carries Not merged: its line's marks come only from `runRef?.ref.startsWith("refs/remotes/")`. When a Draft PRD session commits on the run's branch and Kiln's push is refused, `src/engine/engine.ts` stops before it sets `record.prdDirectory`, so the PRD loop's `holding` filters that branch out and the only line for the work names the unmerged branch with no Not merged, though the branch holds documents the shared branch lacks.
  - An initiative list read from the local shared branch whose rows can't be read gets `marks: []` with no `uncommitted(one.folder)` check, and the copies loop skips its checkout copy (`committed?.problem`), so a list with uncommitted changes carries no Not committed. Its sibling for a readable list does make the check.
  - Where Kiln can't tell the shared branch, source material on disk only in a worktree other than the main checkout names the main checkout's branch (`checkoutBranch()` reads `HEAD` of `cwd`) instead of the branch of the worktree holding it.
  - Done when no site the search returns fails.

## Phase dependencies
1 (the home list, its placing and branch marks); 7 (the marks this completes).
