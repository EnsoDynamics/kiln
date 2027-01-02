# Phase 1: Track learning and Fast execution

**Parent PRD:** docs/changes/kiln-fast-track/kiln-fast-track-prd.md
**Technical design:** docs/changes/kiln-fast-track/kiln-fast-track-technical-design.md — relevant sections: "Reading the PRD's Track Line (AC-METHOD-01)", "Learning Both Tracks From the Installed Method (AC-METHOD-02, AC-METHOD-04)", "Initial Track and Audit Limits (AC-TRACK-04, AC-FAST-03, AC-FAST-06)", "Refreshing Track Across Reopens, Check Again, Branch Switches, Reset, and Continuation", "Passing Track to Requirements Sessions (AC-METHOD-03)", "Fast Requirements Execution and Build Start (AC-FAST-01 to AC-FAST-05, AC-CARD-04)", "Stage Keys, Slot Ordering, and Model Mapping on Fast", "Data Models" (`schemaVersion: 39`, `settings-defaults.json` `schemaVersion: 2`, `requirements-plan.json`)
**Model tier:** standard

## Summary
Read each PRD's Track line, learn both Full and Fast stages from the installed Enso Method in cached v3 plan bindings, pass the chosen track to requirements sessions, and run Fast requirements stages and builds (including optional technical designs and per-track audit limits) while preserving Full behavior.

## Acceptance criteria covered
AC-METHOD-01, AC-METHOD-02, AC-METHOD-03, AC-FAST-01, AC-FAST-03, AC-FAST-04, AC-FAST-05, AC-FAST-06

## Out of scope for this phase
Older-method Fast-support holds and Settings/Start Card/Header UI, separate Fast saved-defaults actions, manual mid-run track switching, and automatic Fast build start with `finalReviewSkipped` holds (Phase 2). Plan and Models tab Fast views, run-page progress text, and mid-run offer/move banners (Phase 3). Home screen Fast routing and hand-run Fast audit counting (Phase 4). Terminal controls and user guides (Phase 5).

## Phase dependencies
None.

## Phase-specific notes
- Persist `settings.fastHeldAgainstFull` in schema 39 and include it in `requirementsStagePrompt` here so `AC-METHOD-03` is complete; automatic moves to Full and verifying `fastHeldAgainstFull` blocks them belong to Phase 3 (`AC-LIVE-02`, `AC-LIVE-03`).
- Include the foundational `trackPlanKeys`, `planSlotOf`, and `runTrack` settlement matching needed for Fast requirements runs; Plan tab display, finished-documents Fast rows, and `POST /api/model` skipped-stage handling belong to Phase 3 (`AC-PLAN-01`).
