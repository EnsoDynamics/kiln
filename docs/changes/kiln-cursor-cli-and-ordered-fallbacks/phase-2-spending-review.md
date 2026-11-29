# Phase 2: Review spending before work

**Closed:** 2026-11-29

**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Spending authority", "Account evidence and its limits", "Qualification and decisions before implementation"
**Model tier:** demanding — AC-SPEND-01 requires the warning, the paid permission, or unavailable from payer, overflow and cap evidence (rules that interact; money)

**Cursor CLI account:** Use the PRD’s [Cursor CLI authorization](kiln-cursor-cli-and-ordered-fallbacks-prd.md#cursor-cli-authorization) and its remaining balance.

**Subsequent correction (2026-11-29):** This closed phase records the original delivery. [Phase 4](phase-4-cursor-build-run.md#carried-forward-from-stakeholder-feedback-2026-11-29) owns the correction to subscription use, metered warnings and removal of withdrawal. The amended parent criteria govern the build.

## Summary as built
Before Kiln starts, it shows who pays for each agent and model the run can reach, and whether that route is ready, needs a warning, needs permission before a charge, or cannot be used. The same decision covers matching terms for the rest of that run; when it no longer applies, Kiln stops using it and keeps any conversation already started.

## Acceptance criteria covered
AC-SPEND-01, AC-SPEND-02, AC-SPEND-03, AC-SPEND-04

## Out of scope for this phase
Which saved choice starts an activity (Phase 3). Cursor carrying the build (Phase 4). Sending an instruction, pausing, and handing the terminal back (Phase 5). The published record of a real run (Phase 6).

## Phase dependencies
1 (the saved agents, models and fallbacks that identify who could charge)
