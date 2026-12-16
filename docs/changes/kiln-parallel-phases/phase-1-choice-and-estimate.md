# Phase 1: The Phases run choice, what each phase waits for, and the estimate

**Closed:** 2026-12-16

**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "The Schedule" (What a phase waits for; Which phases start: Places, In parallel, Runs alone, One at a time), "The Choice and the Estimate", "Interfaces" (HTTP: `POST /api/settings`; Snapshot: `settings.phasesRun`, `estimates`, each plan phase), "Data Models" (Settings; A recorded plan phase)
**Model tier:** standard

## Summary
A person can choose, for one PRD, whether its phases run one at a time or in parallel with at most two or three at once, and sees at once what parallel buys and costs for this plan: how many phases can run beside another, about how much less time the planned phases take, about how many more tokens the build uses, and a diagram of which phases run together. Kiln works that estimate out from the phase documents' dependency lists, read by one strict rule, and saves each phase's reading with the plan. The choice changes nothing about how a build runs yet.

## Acceptance criteria covered
AC-MODE-02, AC-MODE-03, AC-MODE-05, AC-EST-01, AC-EST-02, AC-EST-03, AC-EST-04, AC-START-02, AC-THRESH-03

## Out of scope for this phase
A phase working in a worktree of its own and merging back (Phase 2). Several phases in progress at once, and what a change of the choice does to a run (Phase 3). The account threshold itself and the Accounts card (Phase 6). The plan rows' lines, `kiln settings` and the public guide (Phase 7).

## Phase dependencies
None

## Phase-specific notes
- Builds the Phases run choice and its block on all three screens the PRD names: Documents found, a requirements run's final review, and a run's Settings for this PRD with its one line and **Change**. The settings route and the journal's settings instruction take the choice before and after Start. The engine still runs one phase at a time whatever is chosen; Phase 3 owns AC-MODE-01 and AC-MODE-04 and proves them once the choice changes how phases run.
- The schedule function built here holds what the estimate needs: each phase's reading, places, which phases run alone, and plan order. Later phases add what holds the run and the forecast to the same function.
- Raises the record schema to 34 (design, "Data Models"). Later phases add their fields, and Phase 5 the takeover record's migration, under 34 without raising it again, since nothing is released mid-branch.
