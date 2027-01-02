# Phase 3: Plan and Models tabs, run progress, and mid-run banners

**Parent PRD:** docs/changes/kiln-fast-track/kiln-fast-track-prd.md
**Technical design:** docs/changes/kiln-fast-track/kiln-fast-track-technical-design.md — relevant sections: "Switching Tracks and Mid-Run Banners (AC-TRACK-05, AC-LIVE-01, AC-LIVE-02, AC-LIVE-03)", "Stage Keys, Slot Ordering, and Model Mapping on Fast", "Start Card, Page Header, Plan Tab, and Models Tab (AC-CARD-01 to AC-CARD-04, AC-PLAN-01 to AC-PLAN-03)" (Plan Tab, Models Tab, Page Header/Run State/Journey Bar), "Interfaces" (`HTTP` `POST /api/track-notice` and `POST /api/model`, `Snapshot`)
**Model tier:** standard

## Summary
Show Fast's skipped stages and tags on the Plan tab, mark design refinement as Not on Fast on the Models tab, reflect Fast's stops in the run header and progress card, and run mid-run Fast offers, automatic moves to Full, and held-against-Full protection with their browser banners.

## Acceptance criteria covered
AC-PLAN-01, AC-PLAN-02, AC-PLAN-03, AC-LIVE-01, AC-LIVE-02, AC-LIVE-03

## Out of scope for this phase
Home screen Fast requirements routing and hand-run Fast audit counting (Phase 4). Terminal status/settings commands, durable control journal crash recovery for track actions, and user guides (Phase 5).

## Phase dependencies
1 (PRD track parser, v3 method bindings, `trackPlanKeys`, and Fast requirements execution); 2 (Track settings, `atFinalReview`, manual mid-run track switching, and `finalReviewSkipped` state)
