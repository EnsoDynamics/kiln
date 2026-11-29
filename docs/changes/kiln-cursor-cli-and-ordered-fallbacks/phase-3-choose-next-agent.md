# Phase 3: Choose the next agent

**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Forecast, dispatch and recovery", "Account evidence and its limits"
**Model tier:** demanding — AC-ROUTE-03 requires one start when Start is retried or two starts arrive together (repeated work; lost records)

**Cursor CLI account:** Use the PRD’s [Cursor CLI authorization](kiln-cursor-cli-and-ordered-fallbacks-prd.md#cursor-cli-authorization) and its remaining balance.

## Summary
Kiln reads each account's applicable usage without starting a model turn, decides which saved agent and model starts each activity from the person's policy, and explains a refusal or an earlier choice that was passed over. A repeated or overlapping start does not run the work twice.

## Acceptance criteria covered
AC-MODEL-06, AC-ROUTE-01, AC-ROUTE-02, AC-ROUTE-03, AC-ROUTE-04, AC-ROUTE-05, AC-USAGE-01, AC-USAGE-02, AC-SPEND-04 (also applies to this phase's work)

## Out of scope for this phase
Cursor carrying the build and recovering a saved Cursor conversation after a mid-work quota limit (Phase 4). Sending an instruction, pausing, and handing the terminal back (Phase 5). The published record of a real run (Phase 6).

## Phase dependencies
1 (the saved rows, policies and activity overrides); 2 (the spending decision each candidate must already have)
