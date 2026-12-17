# Phase 4: What one phase's stop holds up, through usage waits, whole-run stops and restarts

**Closed:** 2026-12-17

**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "The Schedule" (Which phases start: Work that isn't a phase; What holds the run; Held back for an account), "Phases in Progress" (Restart; Exit, Ctrl+C and keep-awake; Usage waits), "A Parallel Phase's Workspace" (Removal: A start from the Folder missing page), "Interfaces" (Snapshot: `runStops`, `restartReview`), "Verification" (The Folder missing Git limits)
**Model tier:** demanding — AC-STOP-01 requires that nothing new starts while a billing approval is pending, among holds that combine: a stop of the whole run, a usage wait, a restart (rules that interact; money)

## Summary
When one phase stops, the phases beside it carry on and only the phases that wait for it are held. A phase waiting for usage keeps its place while the others work, and a phase that would start on the account at its limit waits for that account too. A stop that isn't one phase's, such as a pending billing approval, lets running phases finish and starts nothing new until the person resolves it. After Kiln stops or the computer restarts, one Resume Kiln carries on every phase that was in progress, and a start from the Folder missing page does the same.

## Acceptance criteria covered
AC-STOP-01, AC-AUDIT-01 (also applies to this phase's work)

## Out of scope for this phase
The pause controls and what a pause of the run holds (Phase 5). The card for a stop of the whole run, the restart review's card and a waiting phase's card (Phase 7); tests here read the snapshot.

## Phase dependencies
2 (the run's stop, and the done check a start from the Folder missing page judges each phase by); 3 (a lane for each phase in progress, and the scheduler)

## Phase-specific notes
- AC-AUDIT-01 applies to the preflight that is due after a restart while phases hold places: it runs with nothing beside it (design, "Which phases start", Work that isn't a phase).
- Settle the design Open Question "A usage refusal with Resume after a usage limit off" here and record the answer in the design.

## Carried forward from Phase 2
- A start from the Folder missing page on the run's own branch is refused as "behind origin's, so its first push would be rejected" when a parallel phase has landed and the PRD's worktree had not been fast-forwarded before its folder went (`availability` in `src/engine/folder-facts.ts`). A parallel run makes no such push: the first pass after Start fast-forwards the branch (design, "Removal"). So once a parallel phase has started, a branch that is only behind origin's is a usable starting point; a diverged one still isn't.

## Carried forward from Phase 3
- After a restart each phase holding a place is already recovered in a lane of its own, and a second phase's refused launch writes no second billing hold (`recoverLanes` in `src/engine/engine.ts`). What is left is how the holds combine: one Resume Kiln over every listed phase, the preflight that comes first, and the order of the run's stops.
- A waiting phase's `inProgress` entry doesn't yet say what holds its automatic resume: the billing approval and the restart review are this phase's, the run pause Phase 5's (design, "Interfaces", Snapshot).
- A usage wait whose reset passes while another phase's instruction is being applied or its launch is starting is taken up by the pass after it settles (`resumeWait` and `takeHeldKicks`). No test drives it yet: it belongs with this phase's usage wait tests, with a Pause after request pending in one case.
