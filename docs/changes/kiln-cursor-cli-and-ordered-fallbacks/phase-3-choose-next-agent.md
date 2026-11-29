# Phase 3: Choose the next agent

**Closed:** 2026-11-29

**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Forecast, dispatch and recovery", "Account evidence and its limits"
**Model tier:** demanding — AC-ROUTE-03 requires one start when Start is retried or two starts arrive together (repeated work; lost records)

**Cursor CLI account:** The Phase 2 account and usage checks submitted no model turns. No incremental charge has been observed against the PRD’s [$20 Cursor authorization](kiln-cursor-cli-and-ordered-fallbacks-prd.md#cursor-cli-authorization).

**Subsequent correction (2026-11-29):** This closed phase records the original delivery. [Phase 4](phase-4-cursor-build-run.md#carried-forward-from-stakeholder-feedback-2026-11-29) owns the correction to subscription use, metered warnings and removal of withdrawal. The amended parent criteria govern the build.

## Summary as built
Kiln reads each account's applicable usage without starting a model turn, decides which saved agent and model starts each activity from the person's policy, and explains a refusal or an earlier choice that was passed over. A repeated or overlapping start does not run the work twice.

## Acceptance criteria covered
AC-MODEL-06, AC-ROUTE-01, AC-ROUTE-02, AC-ROUTE-03, AC-ROUTE-04, AC-ROUTE-05, AC-USAGE-01, AC-USAGE-02, AC-SPEND-04 (also applies to this phase's work)

## Out of scope for this phase
Cursor carrying the build and recovering a saved Cursor conversation after a mid-work quota limit (Phase 4). Sending an instruction, pausing, and handing the terminal back (Phase 5). The published record of a real run (Phase 6).

## Phase dependencies
1 (the saved rows, policies and activity overrides); 2 (the spending decision each candidate must already have)

Use the execution's spending decision for each candidate's agent and model when forecasting or dispatching. The provider's usage reading can trigger a fallback. Only the matching spending review can authorize it. The technical design's “Spending qualification” records which personal routes Phase 2 could identify.
