# Phase 1: The Accounts card and a threshold for each agent

**Closed:** 2026-12-06

**Parent PRD:** [Kiln Accounts and Usage](kiln-accounts-and-usage-prd.md)
**Technical design:** [Kiln Accounts and Usage technical design](kiln-accounts-and-usage-technical-design.md) — relevant sections: "Account Readings", "The Accounts Card", "Thresholds" (In force, Launching, Wording, Carried over), "Interfaces" (Settings files; Snapshot `accounts` and `settings.models.fallback.thresholds`; HTTP `POST /api/metadata/refresh` and the account routes; Command line `kiln account` and `--threshold --agent`), "Data Models", and the Design Decisions rows on readings, entries, tags, marks and the headline, thresholds, the schema and the one Refresh
**Model tier:** standard

## Summary
A run's pages replace the separate account and billing cards with one Accounts card listing every signed-in agent account, Cursor CLI included with its two usage pools, tagged by its place in the run and showing each limit against that agent's own fallback threshold and what happens next. Each agent gets its own threshold, which Kiln's launch decisions and messages use, which earlier saved settings carry over into, and which `kiln account` and the Model defaults commands report and set.

## Acceptance criteria covered
AC-READ-01, AC-READ-02, AC-READ-03, AC-THRESH-02, AC-THRESH-03, AC-THRESH-04, AC-ACCT-01, AC-ACCT-02, AC-ACCT-03, AC-ACCT-04, AC-ACCT-05, AC-ACCT-06, AC-NEXT-01, AC-NEXT-02, AC-NEXT-03, AC-PAY-01, AC-CLI-01

## Out of scope for this phase
Everything on Model defaults: the switch between every PRD and this PRD only, saving each change as it is made, the Accounts card above the table and its Refresh, the picker's usage, the table's groups and cells, and the threshold option with one percentage for each agent (Phase 2). The Models card on a run's pages and the audits' rows before Start (Phase 2). The name Model for each kind of work and the public guide (Phase 2). Of AC-ACCT-06, this phase builds the Refresh on a run's pages; Model defaults' Refresh and the end of its Refresh models link are AC-DEFAULTS-01's.

## Phase dependencies
None.

## Phase-specific notes
- The module with no file access that holds the counted-limits rule, the recorded-limit rule and Cursor's model-to-pool mapping (Design Decisions, "Which limits are marked, and the headline") is extracted here, since the server's marks, headlines and `next` lines need it; Phase 2's page reuses it.
- Until Phase 2 rebuilds them, the existing Model defaults page and Models block keep working on schema 5 settings: the page's single threshold field saves `threshold`, which sets every agent's (Interfaces, HTTP).
