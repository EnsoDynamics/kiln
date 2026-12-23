# Phase 1: One bar, one set of tabs and one plan on every page of a PRD

**Closed:** 2026-12-22

**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "The Bar and the Header", "Pages and Addresses", "The Plan"; in "Data Models", `journey.furthest` and `requirementsBefore`; in "Interfaces", the snapshot's `journey`, `header` and `plan`
**Model tier:** standard

## Summary
A PRD has one start page, one run page and one session page, in place of a separate screen for each state. All three show one bar with the whole way from the requirements to the merge, and a header that says what is happening and what comes next. The start and run pages share the tabs and one plan in four sections, every way back looks the same, and the pages work on a phone.

## Acceptance criteria covered
AC-JOURNEY-01, AC-JOURNEY-02, AC-JOURNEY-03, AC-JOURNEY-04, AC-START-01, AC-START-02, AC-PLAN-01, AC-PLAN-03, AC-PLAN-04, AC-BACK-01, AC-SAME-03, AC-SAME-02 (also applies to this phase's work), AC-KEEP-01 (also applies to this phase's work)

## Out of scope for this phase
What the Models and Settings tabs hold, saved defaults, and changing a model from the plan (Phase 2). The cards of running and paused work, the session page's contents and the Accounts card (Phase 3). The start card's summary and checks, and answering a review (Phase 4). Stops and their terminal commands (Phase 5). The merge's card, the new terminal commands and the guides (Phase 6).

## Phase dependencies
None

## Phase-specific notes
- Until the phase that rebuilds it, each tab, card and stop holds today's parts and controls in its new place, so every state of a PRD still works when this phase closes.
- "When the Connection Is Lost" starts here, with the header, the marker, the plan and the disabled controls. Each later phase proves it for the parts it builds.
- From AC-KEEP-01's table, this phase places what stands in the Plan tab, the line about Kiln's terminal, and Earlier deliveries below the tabs. The tick that saves a stage's model is Phase 2's.
