# Phase 1: Choose Antigravity and see its account

**Closed:** 2026-12-17

**Parent PRD:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md
**Technical design:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-technical-design.md — relevant sections: "Existing Code", "Choosing a Model", "Account, Limits and Billing", "Commands and control API", "Data Models"
**Attended:** the person at the build computer opens `agy` once in a terminal and finishes its first-run screens, which Phase 3's takeover needs
**Model tier:** standard

## Summary
A person can pick an Antigravity CLI model anywhere Kiln asks for one, and see Antigravity's account beside the others: its four limits, its threshold, how it pays, and what to fix when it isn't ready. Anyone who doesn't pick it sees no change in their runs.

## Acceptance criteria covered
AC-CHOOSE-01, AC-CHOOSE-02, AC-CHOOSE-03, AC-CHOOSE-04, AC-CHOOSE-07, AC-LIMIT-01, AC-LIMIT-03, AC-READY-01, AC-READY-02, AC-BILL-03, AC-RUN-04

## Out of scope for this phase
Running any work on Antigravity CLI, starting on it without a pick, which limits decide where work starts or waits, and what each way of paying allows, including the warning and choice for separate charges (Phase 2). Messages, Pause now and takeover (Phase 3). The real build, the validation page and the guides (Phase 4).

## Phase dependencies
None.

## Phase-specific notes
Until Phase 2 adds the session, a launch that reaches Antigravity CLI stops with an error that names it, and never falls through to another agent's launch.
