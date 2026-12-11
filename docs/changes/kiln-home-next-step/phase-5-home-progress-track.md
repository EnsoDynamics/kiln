# Phase 5: Show the progress track and line details

**Closed:** 2026-12-09

**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [The home list contract](kiln-home-next-step-technical-design.md#the-home-list-contract) · [Verification and delivery](kiln-home-next-step-technical-design.md#verification-and-delivery)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

Each unfinished line shows progress from source material to merge, with details available by mouse or keyboard. The list command reports the same next step, progress and delivery reference, and the guides describe the finished screen.

## Acceptance criteria covered

AC-PATH-01, AC-PATH-02, AC-PATH-03, AC-PATH-04, AC-PATH-05, AC-PATH-06, AC-PATH-07, AC-PATH-08, AC-LINE-01, AC-LINE-02, AC-LINE-03, AC-LINE-04, AC-CLI-01, AC-GUIDE-01

## Out of scope for this phase

Changes to run pages and to the actions behind the home controls remain outside this phase.

## Phase dependencies

- 1 (eligible phase counts)
- 2 (Finished lines and their delivery references)
- 3 (the two audit steps)
- 4 (method rows, step evidence and the current or next action)

## Phase-specific notes

Verify that Checking and Unknown highlight no next step, that a settled Unknown and its reason agree in the terminal, and that a progressive update preserves focus and open details. Check folded and expanded lines at narrow and wide widths, keyboard focus across a refresh, and agreement between the browser and standalone list at the same revision.

From phase 3: the Audits stage's two pieces come from the line's `audits` (`src/home/audits.ts`): status and, for a Skipped piece, the reason its tip gives.

From phase 4: every unfinished line carries `nextStep` (`src/home/next-step.ts`), which the page shows in place of the sentence and the list command already gives as `next_step`. `HomeItem.sentence` is still computed and given by the list command; remove it there together with the five steps (AC-CLI-01). Its Needs you wording feeds `nextStep.title`, so keep that wording when the field goes. For the track, a known requirements step's stage comes from `plan.stages` by skill and the hand-run evidence (`handRunStage`) gives the furthest stage done; Checking and Unknown carry no skill and highlight no piece. A working line's `nextStep` lead is its step's tip lead (AC-PATH-08).

Known failures, verified 2026-12-09 on a clean export of the phase 3 commit: both tests in `src/kiln-run-exit.integration.test.ts` and eight run-page layout tests in `src/server/view-in-browser.integration.test.ts` (documents-found, running, paused, complete, disconnected) fail before this PRD's home work touches them. They aren't this PRD's to fix.
