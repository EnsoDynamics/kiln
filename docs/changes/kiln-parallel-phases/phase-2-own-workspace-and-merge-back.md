# Phase 2: A phase builds in a workspace of its own and merges back

**Closed:** 2026-12-16

**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "Design Decisions", "The Schedule" (Which phases start: Where a phase works; What holds the run: The run's stop; The plan), "Phases in Progress" (Helper commands a session runs), "A Parallel Phase's Workspace", "Merging Back and the Done Check" (The check; A merge back that isn't finished), "Data Models", "Integration Points", "Verification" (Git behavior)
**Model tier:** demanding — AC-TREE-02 requires a phase's worktree and branch to go only once their work is in the feature branch on origin, through a removal that is interrupted or repeated (repeated work; a wrong removal loses a phase's unmerged work)

## Summary
With In parallel chosen, Kiln gives a phase a folder and branch of its own, cut from the PRD's feature branch, with a worktree of every repository the PRD uses. The phase's session is told it works beside other phases and brings its own work into the feature branch by the Enso Method's steps. Kiln counts the phase done only when that work is in the feature branch on origin, then removes the folder and branch, and keeps any that still hold work. Phases still run one after another in this phase.

## Acceptance criteria covered
AC-TREE-01, AC-TREE-02, AC-TREE-03, AC-TREE-04, AC-MERGE-01, AC-MERGE-02, AC-MERGE-03, AC-MODE-03 (also applies to this phase's work)

## Out of scope for this phase
More than one phase in progress, starting phases by their dependencies, and the parts of a phase split mid-build starting beside it (Phase 3). The billing hold as a stop of the whole run, usage waits and restarts across phases (Phase 4). The card line naming whose work a phase is bringing in (Phase 7). A live run with real agents (Phases 3 and 5).

## Phase dependencies
1 (the Phases run setting, and each phase's recorded runs-alone reading)

## Phase-specific notes
- The engine still holds one phase in progress: phases start in today's order, one at a time. What In parallel changes here is where a phase works, where the plan is read (one commit of the feature branch) and how its done check judges it.
- Builds the run's stop as the plan read and the fast-forward of the PRD's worktree raise it, with its Check again and its waiver rule. Phase 4 adds the billing hold beside it and the order of stops.
- The helper commands find their phase from the folder they run in and send it. The `409 phase_required` answer comes with Phase 3, when more than one phase can hold a place.
- Covers development delivery for a parallel phase and what a waived item is checked against (design, "Merging Back and the Done Check", The check).
- Settle these design Open Questions here and record each answer in the design: "A phase closed outside the run", "The run's stop across a change to One at a time", "A waived assessment on a phase with no pushed commit", "Uncommitted files in an adopted PRD worktree", "Parallel phases from an earlier execution", "Reset and workspaces not removed".
