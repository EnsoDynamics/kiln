# Phase 1: Optional implementation steps and audit loop limits of 0

**Closed:** 2026-12-07

**Parent PRD:** docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md
**Technical design:** docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-technical-design.md — all sections
**Model tier:** standard

## Summary
Each PRD's settings let the person turn off deliverable review, test hardening or the refactor pass for that PRD. Each implementation phase Kiln starts afterwards is asked in plain words to skip the steps that are off. The run's pages, `kiln status` and the pull request show what each phase skipped, and show a step that ran anyway. Either audit loop limit can be set to 0, and that audit then does not run.

## Acceptance criteria covered
AC-STEPS-01, AC-STEPS-02, AC-STEPS-03, AC-STEPS-04, AC-STEPS-05, AC-PASS-01, AC-PASS-02, AC-PASS-03, AC-SHOW-01, AC-SHOW-02, AC-SHOW-05, AC-SHOW-03, AC-SHOW-04, AC-ZERO-01, AC-ZERO-02, AC-ZERO-03, AC-BOT-01, AC-BOT-02, AC-GUIDE-01

## Out of scope for this phase
The PRD's Out of Scope list.

## Phase dependencies
None.

## Pending human actions
- Whoever builds this: update the Enso Method in Claude Code and in Codex on the build computer to the copy with **Steps the User Can Skip** (5 December 2026 or later). Then have a session run the live proof in the technical design's Delivery section: one phase each on Claude Code and Codex, asked to skip deliverable review and test hardening. It settles STEPS-004. At this phase's build, Claude Code's installed copy predated that section and Codex had none, so the proof has not run.
