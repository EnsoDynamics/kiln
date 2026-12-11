# Phase 4: Name the next session

**Closed:** 2026-12-09

**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [Reading the method and the repository](kiln-home-next-step-technical-design.md#reading-the-method-and-the-repository) · [The home list contract](kiln-home-next-step-technical-design.md#the-home-list-contract)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

Each unfinished line names the next session or human action when its evidence supports one. A working line identifies the current activity and what follows, and a line can still explain its standing while the method’s plan is unavailable.

## Acceptance criteria covered

AC-NEXT-01, AC-NEXT-02, AC-NEXT-03, AC-NEXT-04, AC-NEXT-05, AC-NEXT-06, AC-NEXT-07, AC-NEXT-08

## Out of scope for this phase

The full track, summary and detail layout, and matching terminal output come in phase 5.

## Phase dependencies

- 1 (the next eligible phase and its place in the plan)
- 3 (audit status and the merge decision)

## Phase-specific notes

Publish usable lines before slow evidence reads finish. Exercise a delayed check resolving to a known skill and one resolving to Unknown, an unplaceable or stale report, and conflicting or partial history. Check the confirmed Waiting for usage line, interrupted tip and reset details. Include the requirements tips that associate a reported next skill with a known stage. Exercise an empty review commit on an otherwise identical branch, a changed method and an older cache entry through the home list.

From phase 3: `src/home/audits.ts` decides each whole-PRD audit as `done`, `to_come` or `skipped` with its tip reason, and the scan exposes it as `audits` on every unfinished line with a PRD. Ready to merge already waits on it. Until this phase replaces the sentence, a line built by hand with an audit left says "Next: the delivery audit." or "Next: the test audit."; the headline names that audit's skill and name (AC-NEXT-02's fourth row) from the same `audits` value.
