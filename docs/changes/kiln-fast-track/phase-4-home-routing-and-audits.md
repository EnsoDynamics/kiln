# Phase 4: Home screen Fast routing and hand-run audit counting

**Parent PRD:** docs/changes/kiln-fast-track/kiln-fast-track-prd.md
**Technical design:** docs/changes/kiln-fast-track/kiln-fast-track-technical-design.md — relevant sections: "Home Screen Routing and Audits (AC-HOME-01, AC-HOME-02)" (`Fast Requirements Routing and Track Bar`, `Fast Audit Counting on Hand-Run Phased PRDs`), "Data Models" (`Phase Plan and Hand-Run Audit Contracts`)
**Model tier:** standard

## Summary
Route Fast PRDs through Fast's installed-method stages on the home screen (or report Next step unknown on older methods), and count hand-run phased Fast delivery and test audits from the PRD's Track line and repository history across Home, Start, and Continue.

## Acceptance criteria covered
AC-HOME-01, AC-HOME-02

## Out of scope for this phase
Terminal status/settings commands and user guides (Phase 5).

## Phase dependencies
1 (PRD track parser, v3 method bindings, and schema 39 track fields); 2 (`finalReviewSkipped` home classification in `src/home/scan.ts`)
