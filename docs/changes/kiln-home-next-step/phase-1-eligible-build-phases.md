# Phase 1: Exclude cancelled phases

**Closed:** 2026-12-08

**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [Phase membership and audit decisions](kiln-home-next-step-technical-design.md#phase-membership-and-audit-decisions)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

Kiln leaves cancelled phases out when it starts, resumes or offers more work. The home screen counts what was built and what was cancelled, including plans where every phase was cancelled.

## Acceptance criteria covered

AC-READ-01

## Out of scope for this phase

The commit or pull request shown under Finished comes in phase 2. Phase 3 determines which audits remain.

## Phase dependencies

None.

## Phase-specific notes

Exercise a retained plan from before the change as well as a fresh plan. Check both the next session Kiln actually starts and the counts on the home screen.
