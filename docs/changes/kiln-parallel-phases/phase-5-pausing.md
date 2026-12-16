# Phase 5: Pause the run or one phase

**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "Design Decisions" (A pause of one phase; The run's Pause now), "Pausing", "Interfaces" (HTTP: `/api/live/pause-run`, `/api/live/cancel-pause-run`; Snapshot: `pause`), "Data Models" (The takeover record), "Delivery" (Expected build spend)
**Model tier:** standard

## Summary
In a run with phases in parallel, Pause now on the run's page pauses every running phase at once, and a phase whose agent can't be paused finishes and merges back first; resuming any one phase starts the schedule again. Pausing one phase, or taking it over in a terminal, holds up only the phases that wait for it. The pause-after choice starts nothing new and pauses once every phase in progress is done.

## Acceptance criteria covered
AC-STOP-02, AC-STOP-03, AC-MODE-05 (also applies to this phase's work)

## Out of scope for this phase
How the header, the home line and each phase's card show paused and pausing phases (Phase 7); this phase builds the run's pausing panel and the pause-after label.

## Phase dependencies
3 (a lane for each phase in progress, and instructions that name their phase); 4 (the holds on a phase's automatic resume, recovery after a restart, and a start from the Folder missing page over several phases)

## Phase-specific notes
- AC-MODE-05 applies to the takeover record's migration: a run paused or taken over before the upgrade carries on as it was.
- Of the two live runs in the design's Delivery section (Expected build spend), run the one with one phase on Claude Code and one on Codex here, pressing the run's Pause now while both run. It proves that the Codex phase finishes and merges back under the pause (AC-STOP-02) and that a Codex session lands as Phase 3's live run showed for Claude Code.
