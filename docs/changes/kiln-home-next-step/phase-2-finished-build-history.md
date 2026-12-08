# Phase 2: Show where finished work landed

**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [Finding the build's landing commit](kiln-home-next-step-technical-design.md#finding-the-builds-landing-commit) · [The home list contract](kiln-home-next-step-technical-design.md#the-home-list-contract)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

A Finished line identifies where a build or a fully cancelled plan reached the shared branch. It also gives the two Kiln changes missing their completion markers their original build dates and puts all three misclassified changes under Finished.

## Acceptance criteria covered

AC-FIN-01, AC-FIN-02, AC-READ-03

## Out of scope for this phase

Audit readiness on unmerged work comes in phase 3. Phase 5 carries the Finished reference through to terminal output.

## Phase dependencies

- 1 (eligible leaves and cancellation counts)

## Phase-specific notes

Verify the three named changes against Kiln’s own Git history. The Finished summary disclosure and removal of its old track belong here so the line can be checked in the browser.
