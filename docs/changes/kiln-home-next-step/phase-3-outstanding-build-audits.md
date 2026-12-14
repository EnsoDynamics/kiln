# Phase 3: Show which audits remain

**Closed:** 2026-12-09

**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [Phase membership and audit decisions](kiln-home-next-step-technical-design.md#phase-membership-and-audit-decisions) · [Reading the method and the repository](kiln-home-next-step-technical-design.md#reading-the-method-and-the-repository) · [The home list contract](kiln-home-next-step-technical-design.md#the-home-list-contract)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

After a phased build, the home screen shows which audits still cover the work. It offers the merge when that is the only action left.

## Acceptance criteria covered

AC-PATH-09, AC-READ-02

## Out of scope for this phase

The full next-session headline comes in phase 4 and the rest of the track in phase 5.

## Phase dependencies

- 1 (eligible phases and completed build counts)

## Phase-specific notes

Verify that a PRD built in one session without phases skips both whole-PRD audits and awaits a human merge. A plan with one phase still follows the phased audit rules. Expose the two audit steps on the home line in this phase. Compare a delivered Kiln run after a later fix with the same change made to work built by hand.
