# Phase 2: Settings, Start Card, and automatic Fast build start

**Parent PRD:** docs/changes/kiln-fast-track/kiln-fast-track-prd.md
**Technical design:** docs/changes/kiln-fast-track/kiln-fast-track-technical-design.md — relevant sections: "Learning Both Tracks From the Installed Method (AC-METHOD-02, AC-METHOD-04)" (`fastSupport` states), "Track Lifecycle, Switching, and Live Signals", "Fast Requirements Execution and Build Start (AC-FAST-01 to AC-FAST-05, AC-CARD-04)", "Skipped-Final-Review Build Hold (`finalReviewSkipped: true`)", "Settings Tab and Separate Fast Defaults (AC-TRACK-01 to AC-TRACK-03, AC-TRACK-05, AC-FAST-02, AC-FAST-07, DEFAULTS-001)", "Start Card, Page Header, Plan Tab, and Models Tab (AC-CARD-01 to AC-CARD-04, AC-PLAN-01 to AC-PLAN-03)" (Start Card and Page Header), "Skipped-Final-Review Build Hold on Home", "Interfaces" (`HTTP`, `Snapshot`)
**Model tier:** standard

## Summary
Add the Settings Track comparison selector, separate Fast saved defaults, Start Card Track block and five-line summary, page header Track display, older-method Fast-support holds, manual mid-run track switching, refinement-confirmation omission on Fast, and automatic Fast build start (pausing cleanly without a review when a build hold blocks).

## Acceptance criteria covered
AC-METHOD-04, AC-TRACK-01, AC-TRACK-02, AC-TRACK-03, AC-TRACK-04, AC-TRACK-05, AC-CARD-01, AC-CARD-02, AC-CARD-03, AC-CARD-04, AC-FAST-02, AC-FAST-07

## Out of scope for this phase
Plan tab skipped rows and finished Fast document rows, Models tab `Not on Fast`, run-page `Next stop for you` wording, and mid-run `fast_offer` / `moved_to_full` banners (Phase 3). Home screen Fast requirements routing and hand-run Fast audit counting (Phase 4). New terminal track flags, online/offline status/settings projections, crash recovery, and guides (Phase 5).

## Phase dependencies
1 (PRD track parser, v3 method bindings, schema 39 record fields, `settings-defaults.json` schema 2, and Fast requirements execution)

## Phase-specific notes
- Include manual mid-run track-switch cursor handling (`fastResumeCursor`, stripping Fast-only `prd_refined`, `designSpan` cleanup, and `SWITCH-002` early-review pause behavior) here so `AC-TRACK-05` works across every switching point; Phase 3 reuses it for automatic moves and banner actions.
- Include `RunLine` and `src/home/scan.ts` classification of `finalReviewSkipped: true` under `needs_you` here so `AC-FAST-02` agrees on Home immediately.
